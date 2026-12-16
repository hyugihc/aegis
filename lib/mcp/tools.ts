import {
  breakdown,
  emptyPortfolio,
  getHoldingLabels,
  lineRows,
} from "@/lib/portfolio";
import { buildDssPayload } from "@/lib/dss";
import { resolveLivePrices } from "@/lib/prices/live-engine";
import {
  getPortfolioSummaryContext,
  getDssContext,
  getCashflowRecordsForUser,
  getSnapshotSummariesForUser,
  getProfileAndSettingsForUser,
  addOrUpdateHolding,
  batchUpdateHoldingsForUser,
  recordCashflow,
  getMasterDataForUser,
  upsertMasterItemForUser,
  deleteMasterItemForUser,
  manageHoldingCategoriesForUser,
  createMcpBackup,
  listMcpBackups,
  restoreMcpBackup,
} from "./portfolio-service";

import { AEGIS_MCP_TOOLS, type McpToolDefinition } from "./tool-definitions";
export { AEGIS_MCP_TOOLS, type McpToolDefinition };

function formatIdr(value: number): string {
  return "Rp " + Math.round(value).toLocaleString("id-ID");
}

export async function executeAegisTool(
  toolName: string,
  args: Record<string, unknown>,
  userId: string,
): Promise<{ text: string; isError?: boolean }> {
  try {
    switch (toolName) {
      case "aegis_get_portfolio_summary": {
        const ctx = await getPortfolioSummaryContext(userId);
        const shell = emptyPortfolio();
        shell.holdings = ctx.holdings;
        const latest = ctx.latestSnapshot ?? undefined;
        const rows = lineRows(shell, latest);
        const totalVal = latest ? latest.totalValue : rows.reduce((s, r) => s + r.value, 0);

        const categoryBreakdown = breakdown(rows, "accountCategory");
        const platformBreakdown = breakdown(rows, "platform");

        const summary = {
          user: ctx.profile.displayName || userId,
          currency: "IDR",
          totalNetWorth: formatIdr(totalVal),
          totalNetWorthRaw: totalVal,
          latestSnapshotDate: latest?.date ?? "No snapshot recorded yet",
          totalHoldingsCount: ctx.holdings.length,
          activeHoldingsCount: ctx.holdings.filter((h) => h.active).length,
          assetAllocation: categoryBreakdown.map((item) => ({
            category: item.name,
            value: formatIdr(item.value),
            percentage: totalVal > 0 ? `${((item.value / totalVal) * 100).toFixed(1)}%` : "0%",
          })),
          platformDistribution: platformBreakdown.slice(0, 6).map((item) => ({
            platform: item.name,
            value: formatIdr(item.value),
            percentage: totalVal > 0 ? `${((item.value / totalVal) * 100).toFixed(1)}%` : "0%",
          })),
          topHoldings: rows.slice(0, 5).map((row) => ({
            asset: row.holding.asset,
            symbol: row.holding.assetSymbol,
            value: formatIdr(row.value),
            share: totalVal > 0 ? `${((row.value / totalVal) * 100).toFixed(1)}%` : "0%",
            platform: row.holding.platform,
          })),
        };

        return { text: JSON.stringify(summary, null, 2) };
      }

      case "aegis_list_holdings": {
        const ctx = await getPortfolioSummaryContext(userId);
        const shell = emptyPortfolio();
        shell.holdings = ctx.holdings;
        const latest = ctx.latestSnapshot ?? undefined;
        const rows = lineRows(shell, latest);
        const rowByHoldingId = new Map(rows.map((r) => [r.holdingId, r]));
        const activeOnly = args.activeOnly ?? true;
        const holdingLabels = getHoldingLabels(ctx.settings);

        let holdings = ctx.holdings;
        if (activeOnly) {
          holdings = holdings.filter((h) => h.active);
        }
        if (args.platform) {
          const p = String(args.platform).toLowerCase();
          holdings = holdings.filter((h) => h.platform.toLowerCase().includes(p));
        }
        if (args.category) {
          const c = String(args.category).toLowerCase();
          holdings = holdings.filter((h) => h.accountCategory.toLowerCase().includes(c));
        }

        const enrichedHoldings = holdings.map((h) => {
          const line = rowByHoldingId.get(h.id);
          const customLabels: Record<string, string> = {};
          holdingLabels.forEach((lbl) => {
            const val = (h as Record<string, unknown>)[lbl.id];
            if (typeof val === "string" && val) customLabels[lbl.id] = val;
          });
          return {
            id: h.id,
            asset: h.asset,
            symbol: h.assetSymbol,
            assetType: h.assetType,
            amount: line ? line.amount : 0,
            price: line ? line.price : 0,
            currentValue: line ? formatIdr(line.value) : "Rp 0",
            currentValueRaw: line ? line.value : 0,
            platform: h.platform,
            label: h.label,
            accountCategory: h.accountCategory,
            investmentType: h.investmentType,
            assetMedium: h.assetMedium,
            riskFactor: h.riskFactor,
            liquidity: h.liquidity,
            source: h.source,
            active: h.active,
            notes: h.notes,
            ...(Object.keys(customLabels).length > 0 ? { customLabels } : {}),
          };
        });

        enrichedHoldings.sort((a, b) => b.currentValueRaw - a.currentValueRaw);

        return {
          text: JSON.stringify(
            {
              totalHoldings: enrichedHoldings.length,
              holdings: enrichedHoldings,
            },
            null,
            2,
          ),
        };
      }

      case "aegis_run_dss_rebalance": {
        const snapshotId = args.snapshotId ? String(args.snapshotId) : undefined;
        const { portfolioShell } = await getDssContext(userId, snapshotId);
        const dss = buildDssPayload(portfolioShell, snapshotId);
        if (!dss) {
          return { text: "No snapshot data available in Aegis to run DSS rebalance analysis." };
        }

        const totalVal = dss.total;
        const rebalanceAnalysis = dss.categories.map((cat) => {
          const currentShare = totalVal > 0 ? (cat.value / totalVal) * 100 : 0;
          const deltaPercent = currentShare - cat.target;
          const isOver = deltaPercent > cat.threshold;
          const isUnder = deltaPercent < -cat.threshold;
          const targetValue = (cat.target / 100) * totalVal;
          const deltaValue = cat.value - targetValue;

          let status = "Balanced";
          let actionRecommendation = "Maintain current allocation.";

          if (isOver) {
            status = "Overweight";
            actionRecommendation = `Reduce/Trim ${formatIdr(Math.abs(deltaValue))} (${deltaPercent.toFixed(1)}% above target).`;
          } else if (isUnder) {
            status = "Underweight";
            actionRecommendation = `DCA/Add ${formatIdr(Math.abs(deltaValue))} (${Math.abs(deltaPercent).toFixed(1)}% below target).`;
          }

          return {
            category: cat.name,
            currentValue: formatIdr(cat.value),
            currentShare: `${currentShare.toFixed(1)}%`,
            targetShare: `${cat.target.toFixed(1)}%`,
            threshold: `±${cat.threshold}%`,
            status,
            delta: formatIdr(deltaValue),
            recommendation: actionRecommendation,
          };
        });

        return {
          text: JSON.stringify(
            {
              portfolioTotal: formatIdr(totalVal),
              weightedRiskScore: dss.weightedRiskScore.toFixed(2),
              riskLabel: dss.riskLabel,
              rebalanceRecommendations: rebalanceAnalysis,
              warnings: dss.warnings,
            },
            null,
            2,
          ),
        };
      }

      case "aegis_get_cashflow": {
        const yearFilter = args.year ? Number(args.year) : undefined;
        const records = await getCashflowRecordsForUser(userId, yearFilter);

        const summary = records.map((rec) => {
          const totalIncome = rec.incomes.reduce((s, i) => s + (Number(i.amount) || 0), 0);
          const totalAllocation = rec.allocations.reduce((s, a) => s + (Number(a.amount) || 0), 0);
          const net = totalIncome - totalAllocation;
          return {
            period: `${rec.year}-${String(rec.month).padStart(2, "0")}`,
            totalIncome: formatIdr(totalIncome),
            totalAllocated: formatIdr(totalAllocation),
            netDifference: formatIdr(net),
            notes: rec.notes,
            incomesDetail: rec.incomes,
            allocationsDetail: rec.allocations,
          };
        });

        return {
          text: JSON.stringify({ count: summary.length, cashflowHistory: summary }, null, 2),
        };
      }

      case "aegis_get_snapshots": {
        const limit = Number(args.limit) || 12;
        const summaries = await getSnapshotSummariesForUser(userId, limit);
        const snapshots = summaries.map((s) => ({
          id: s.id,
          date: s.date,
          totalValue: formatIdr(s.totalValue),
          totalValueRaw: s.totalValue,
          notes: s.notes,
          holdingsCount: s.holdingsCount,
        }));

        return { text: JSON.stringify({ count: snapshots.length, snapshots }, null, 2) };
      }

      case "aegis_add_or_update_holding": {
        let normalizedCustomFields: Record<string, string> | undefined;
        if (Array.isArray(args.customFields)) {
          normalizedCustomFields = {};
          for (const entry of args.customFields as Array<{ key?: unknown; value?: unknown }>) {
            if (entry && typeof entry.key === "string" && typeof entry.value === "string") {
              normalizedCustomFields[entry.key] = entry.value;
            }
          }
        } else if (args.customFields && typeof args.customFields === "object") {
          normalizedCustomFields = args.customFields as Record<string, string>;
        }

        const res = await addOrUpdateHolding(userId, {
          ...(args.id ? { id: String(args.id) } : {}),
          ...(args.active !== undefined ? { active: Boolean(args.active) } : {}),
          ...(args.asset !== undefined ? { asset: String(args.asset) } : {}),
          ...(args.assetSymbol !== undefined ? { assetSymbol: String(args.assetSymbol) } : {}),
          ...(args.assetType !== undefined ? { assetType: String(args.assetType) } : {}),
          ...(args.platform !== undefined ? { platform: String(args.platform) } : {}),
          ...(args.label !== undefined ? { label: String(args.label) } : {}),
          ...(args.accountCategory !== undefined ? { accountCategory: String(args.accountCategory) } : {}),
          ...(args.investmentType !== undefined ? { investmentType: String(args.investmentType) } : {}),
          ...(args.assetMedium !== undefined ? { assetMedium: String(args.assetMedium) } : {}),
          ...(args.riskFactor !== undefined ? { riskFactor: String(args.riskFactor) } : {}),
          ...(args.liquidity !== undefined ? { liquidity: String(args.liquidity) } : {}),
          ...(args.notes !== undefined ? { notes: String(args.notes) } : {}),
          ...(normalizedCustomFields ? { customFields: normalizedCustomFields } : {}),
        });

        return { text: JSON.stringify(res, null, 2) };
      }

      case "aegis_batch_update_holdings": {
        const updates = Array.isArray(args.updates)
          ? (args.updates as Array<{ idOrAsset: string; patch: Record<string, unknown> }>)
          : [];
        const res = await batchUpdateHoldingsForUser(userId, updates);
        return { text: JSON.stringify(res, null, 2) };
      }

      case "aegis_record_cashflow": {
        const res = await recordCashflow(userId, {
          year: Number(args.year),
          month: Number(args.month),
          type: args.type === "allocation" ? "allocation" : "income",
          categoryOrSourceName: String(args.categoryOrSourceName ?? ""),
          amount: Number(args.amount),
          notes: args.notes ? String(args.notes) : undefined,
        });
        return { text: JSON.stringify(res, null, 2) };
      }

      case "aegis_get_master_data": {
        const cat = args.category ? String(args.category) : undefined;
        const masterData = await getMasterDataForUser(userId, cat);
        if (cat) {
          return {
            text: JSON.stringify(
              {
                category: cat,
                items: masterData.masters[cat] || [],
                availableCategories: masterData.availableCategories,
              },
              null,
              2,
            ),
          };
        }
        return {
          text: JSON.stringify(
            {
              holdingLabels: masterData.holdingLabels,
              masters: masterData.masters,
            },
            null,
            2,
          ),
        };
      }

      case "aegis_upsert_master_item": {
        const res = await upsertMasterItemForUser(userId, {
          category: String(args.category),
          id: args.id ? String(args.id) : undefined,
          name: String(args.name),
          symbol: args.symbol !== undefined ? String(args.symbol) : undefined,
          type: args.type !== undefined ? String(args.type) : undefined,
          priceSource: args.priceSource as Parameters<typeof upsertMasterItemForUser>[1]["priceSource"],
          priceTicker: args.priceTicker !== undefined ? String(args.priceTicker) : undefined,
          priceUnit: args.priceUnit as Parameters<typeof upsertMasterItemForUser>[1]["priceUnit"],
        });
        return { text: JSON.stringify(res, null, 2) };
      }

      case "aegis_delete_master_item": {
        const res = await deleteMasterItemForUser(userId, {
          category: String(args.category),
          idOrName: String(args.idOrName),
        });
        return { text: JSON.stringify(res, null, 2) };
      }

      case "aegis_manage_holding_categories": {
        const res = await manageHoldingCategoriesForUser(userId, {
          action: args.action === "add" || args.action === "rename" ? args.action : "list",
          id: args.id ? String(args.id) : undefined,
          name: args.name ? String(args.name) : undefined,
        });
        return { text: JSON.stringify(res, null, 2) };
      }

      case "aegis_test_asset_price": {
        const profileData = await getProfileAndSettingsForUser(userId);
        const sym = String(args.symbol || args.asset || "").trim().toUpperCase();
        const live = await resolveLivePrices({
          holdings: [
            {
              id: "mcp-test",
              asset: String(args.asset || sym),
              assetSymbol: sym,
              priceSource: args.priceSource || "auto",
              priceTicker: args.priceTicker || "",
              priceUnit: args.priceUnit || "toz",
            },
          ],
          alphaVantageApiKey: profileData.settings.priceServices.alphaVantageApiKey,
          finnhubApiKey: profileData.settings.priceServices.finnhubApiKey,
          metalsDevApiKey: profileData.settings.priceServices.metalsDevApiKey,
          coinGeckoApiKey: profileData.settings.priceServices.coinGeckoApiKey,
          coinMarketCapApiKey: profileData.settings.priceServices.coinMarketCapApiKey,
          twelveDataApiKey: profileData.settings.priceServices.twelveDataApiKey,
        });

        const price = live.holdingPrices["mcp-test"] ?? live.prices[sym];
        const source = live.holdingSources["mcp-test"] ?? live.sources[sym];
        const ticker = live.holdingSourceTickers["mcp-test"] ?? live.sourceTickers[sym];

        return {
          text: JSON.stringify(
            {
              symbol: sym,
              found: Number.isFinite(price),
              priceIdr: Number.isFinite(price) ? price : null,
              priceFormatted: Number.isFinite(price) ? formatIdr(price) : null,
              resolvedSource: source || null,
              resolvedTicker: ticker || null,
            },
            null,
            2,
          ),
        };
      }

      case "aegis_create_backup": {
        const res = await createMcpBackup(
          userId,
          String(args.label || "MCP Cloud Backup"),
          String(args.reason || "mcp_manual"),
        );
        return { text: JSON.stringify({ success: true, backup: res }, null, 2) };
      }

      case "aegis_list_backups": {
        const limit = Number(args.limit) || 15;
        const backups = await listMcpBackups(userId, limit);
        return { text: JSON.stringify({ count: backups.length, backups }, null, 2) };
      }

      case "aegis_restore_backup": {
        const res = await restoreMcpBackup(userId, String(args.backupId));
        return { text: JSON.stringify(res, null, 2) };
      }

      default:
        return { text: `Unknown tool: '${toolName}'`, isError: true };
    }
  } catch (error: unknown) {
    return {
      text: `Error executing ${toolName}: ${error instanceof Error ? error.message : String(error)}`,
      isError: true,
    };
  }
}
