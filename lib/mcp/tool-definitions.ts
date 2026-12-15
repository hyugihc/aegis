export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const AEGIS_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "aegis_get_portfolio_summary",
    description:
      "Get complete Aegis investment portfolio summary: total valuation (IDR), latest snapshot date, asset allocation breakdown by category, platform distribution, and top holdings.",
    inputSchema: {
      type: "object",
      properties: {
        userId: {
          type: "string",
          description: "Optional user ID to inspect if different from authenticated default.",
        },
      },
    },
  },
  {
    name: "aegis_list_holdings",
    description:
      "List all individual asset holdings in Aegis with units/amounts, latest price, total value, and ALL classification variables (label, accountCategory, investmentType, assetMedium, riskFactor, liquidity, assetType, platform, notes, and custom labels).",
    inputSchema: {
      type: "object",
      properties: {
        platform: {
          type: "string",
          description: "Optional filter by platform (e.g. 'binance', 'ibkr', 'reksadana', 'bank').",
        },
        category: {
          type: "string",
          description: "Optional filter by account category (e.g. 'equity', 'crypto', 'cash', 'gold').",
        },
        activeOnly: {
          type: "boolean",
          description: "Whether to return only active holdings (default: true).",
        },
      },
    },
  },
  {
    name: "aegis_run_dss_rebalance",
    description:
      "Run the Decision Support System (DSS) rebalancing calculation. Compares current portfolio allocations against target allocations, identifies overweight/underweight asset classes, and generates actionable rebalancing advice.",
    inputSchema: {
      type: "object",
      properties: {
        snapshotId: {
          type: "string",
          description: "Optional specific snapshot ID to analyze (defaults to latest snapshot).",
        },
      },
    },
  },
  {
    name: "aegis_get_cashflow",
    description:
      "Retrieve monthly cashflow history including income sources, expense allocations, and net savings rate into the portfolio.",
    inputSchema: {
      type: "object",
      properties: {
        year: {
          type: "number",
          description: "Optional filter for a specific year (e.g. 2026).",
        },
      },
    },
  },
  {
    name: "aegis_get_snapshots",
    description:
      "Get historical net worth and portfolio valuation snapshots over time for trend analysis, compound growth, and drawdown tracking.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Maximum number of recent snapshots to return (default: 12).",
        },
      },
    },
  },
  {
    name: "aegis_add_or_update_holding",
    description:
      "Add a new investment asset or update an existing holding in Aegis, including all classification variables (label, accountCategory, investmentType, assetMedium, riskFactor, liquidity, platform, notes, and customFields).",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Optional existing holding ID to update precisely.",
        },
        active: {
          type: "boolean",
          description: "Whether the holding is active.",
        },
        asset: {
          type: "string",
          description: "Asset name (e.g. 'Bitcoin', 'Vanguard FTSE All-World UCITS ETF', 'USD Dollar').",
        },
        assetSymbol: {
          type: "string",
          description: "Asset ticker or symbol (e.g. 'BTC', 'VWRA', 'PAXG', 'USD', 'IDR').",
        },
        assetType: {
          type: "string",
          description: "Instrument type (e.g. 'Crypto', 'Stock', 'Cash', 'Gold').",
        },
        platform: {
          type: "string",
          description: "Platform/broker/wallet where the asset is held (e.g. 'IBKR', 'Binance', 'Bank Mandiri').",
        },
        label: {
          type: "string",
          description: "Label tag (e.g. 'Equity', 'Cash', 'Crypto', 'Bond').",
        },
        accountCategory: {
          type: "string",
          description: "Account category (e.g. 'Core', 'Satellite', 'Emergency Fund').",
        },
        investmentType: {
          type: "string",
          description: "Investment type (e.g. 'Spot', 'Deposito', 'Exchange Earn', 'ETF').",
        },
        assetMedium: {
          type: "string",
          description: "Asset medium/currency denomination (e.g. 'Rupiah', 'USD Dollar', 'Bitcoin', 'Gold').",
        },
        riskFactor: {
          type: "string",
          description: "Risk rating (e.g. 'Very Low Risk', 'Low Risk', 'Medium Risk', 'High Risk', 'Very High Risk').",
        },
        liquidity: {
          type: "string",
          description: "Liquidity tier (e.g. 'High', 'Medium', 'Low').",
        },
        notes: {
          type: "string",
          description: "Optional notes about the holding or strategy.",
        },
        customFields: {
          type: "array",
          description: "Optional list of custom holding label category key-value pairs.",
          items: {
            type: "object",
            properties: {
              key: { type: "string", description: "Custom holding label category ID." },
              value: { type: "string", description: "Value for this custom category." },
            },
            required: ["key", "value"],
          },
        },
      },
      required: ["asset"],
    },
  },
  {
    name: "aegis_batch_update_holdings",
    description:
      "Bulk update classification variables (label, accountCategory, investmentType, assetMedium, riskFactor, liquidity, platform, notes, active) across multiple holdings in one call. Automatically creates a cloud backup first so changes can be rolled back.",
    inputSchema: {
      type: "object",
      properties: {
        updates: {
          type: "array",
          description: "List of holding updates, each with idOrAsset (holding ID or exact asset name) and patch object.",
          items: {
            type: "object",
            properties: {
              idOrAsset: { type: "string", description: "Holding ID or exact asset name." },
              patch: {
                type: "object",
                description: "Fields to merge onto the holding.",
                properties: {
                  active: { type: "boolean", description: "Whether the holding is active." },
                  assetSymbol: { type: "string", description: "Asset symbol/ticker." },
                  assetType: { type: "string", description: "Instrument type." },
                  platform: { type: "string", description: "Platform/broker/wallet." },
                  label: { type: "string", description: "Label tag." },
                  accountCategory: { type: "string", description: "Account category." },
                  investmentType: { type: "string", description: "Investment type." },
                  assetMedium: { type: "string", description: "Asset medium/currency." },
                  riskFactor: { type: "string", description: "Risk rating." },
                  liquidity: { type: "string", description: "Liquidity tier." },
                  notes: { type: "string", description: "Notes." },
                },
              },
            },
            required: ["idOrAsset", "patch"],
          },
        },
      },
      required: ["updates"],
    },
  },
  {
    name: "aegis_record_cashflow",
    description:
      "Record an income entry or expense/portfolio allocation for a given month in Aegis cashflow tracker.",
    inputSchema: {
      type: "object",
      properties: {
        year: {
          type: "number",
          description: "Year of the record (e.g. 2026).",
        },
        month: {
          type: "number",
          description: "Month number (1 - 12).",
        },
        type: {
          type: "string",
          enum: ["income", "allocation"],
          description: "Whether this entry is an income or an allocation/expense.",
        },
        categoryOrSourceName: {
          type: "string",
          description: "Name of the income source or expense category.",
        },
        amount: {
          type: "number",
          description: "Amount in IDR.",
        },
        notes: {
          type: "string",
          description: "Optional descriptive note.",
        },
      },
      required: ["year", "month", "type", "categoryOrSourceName", "amount"],
    },
  },
  {
    name: "aegis_get_master_data",
    description:
      "Inspect all Aegis Master Data lists and holding label categories: assets (with symbol, type, priceSource, priceTicker, priceUnit), platforms, labels, accountCategories, investmentTypes, assetMediums, riskFactors, liquidities, and custom categories.",
    inputSchema: {
      type: "object",
      properties: {
        category: {
          type: "string",
          description: "Optional specific master category key (e.g. 'assets', 'platforms', 'investmentTypes', 'riskFactors').",
        },
      },
    },
  },
  {
    name: "aegis_upsert_master_item",
    description:
      "Create or update a Master Data item. Use this to fix Asset API mappings (e.g. USDOLLAR -> priceSource:'fiat_fx', priceTicker:'USD') or add/rename platforms, investmentTypes, riskFactors, labels, liquidities, etc. Renames automatically propagate to holdings.",
    inputSchema: {
      type: "object",
      properties: {
        category: {
          type: "string",
          description: "Master category key: 'assets', 'platforms', 'labels', 'accountCategories', 'investmentTypes', 'assetMediums', 'riskFactors', 'liquidities', or custom category ID.",
        },
        id: {
          type: "string",
          description: "Optional existing item ID to update.",
        },
        name: {
          type: "string",
          description: "Display name of the master item.",
        },
        symbol: {
          type: "string",
          description: "For assets: standard ticker symbol (e.g. 'BTC', 'USD', 'VWRA').",
        },
        type: {
          type: "string",
          description: "For assets: instrument type (e.g. 'crypto', 'stock', 'currency', 'commodity').",
        },
        priceSource: {
          type: "string",
          enum: [
            "auto",
            "fiat_fx",
            "manual",
            "coingecko",
            "coinmarketcap",
            "binance_public",
            "twelve_data",
            "alpha_vantage",
            "finnhub",
            "metals_dev",
            "yahoo_finance",
          ],
          description: "For assets: price API source.",
        },
        priceTicker: {
          type: "string",
          description: "For assets: API-specific ticker/ID (e.g. 'USD' for fiat_fx, 'bitcoin' or 'pax-gold' for coingecko, 'VWRA.L' or 'BBCA.JK' for yahoo_finance, 'gold' for metals_dev).",
        },
        priceUnit: {
          type: "string",
          enum: ["toz", "g", "kg"],
          description: "For gold/metal assets: unit ('toz', 'g', or 'kg').",
        },
      },
      required: ["category", "name"],
    },
  },
  {
    name: "aegis_delete_master_item",
    description: "Delete an item from any Master Data category by ID or exact name.",
    inputSchema: {
      type: "object",
      properties: {
        category: {
          type: "string",
          description: "Master category key (e.g. 'assets', 'platforms', 'investmentTypes').",
        },
        idOrName: {
          type: "string",
          description: "Item ID or exact name to delete.",
        },
      },
      required: ["category", "idOrName"],
    },
  },
  {
    name: "aegis_manage_holding_categories",
    description: "List, add, or rename dynamic holding classification label categories (e.g. Sector, Custodian, Horizon).",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["list", "add", "rename"],
          description: "Action to perform.",
        },
        id: {
          type: "string",
          description: "Category ID (required for 'rename').",
        },
        name: {
          type: "string",
          description: "Category display name (required for 'add' and 'rename').",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "aegis_test_asset_price",
    description:
      "Test live price resolution for a specific asset symbol/priceSource/priceTicker/priceUnit configuration against Aegis live price APIs without modifying saved data.",
    inputSchema: {
      type: "object",
      properties: {
        asset: { type: "string", description: "Asset display name (e.g. 'USDOLLAR')." },
        symbol: { type: "string", description: "Symbol (e.g. 'USD', 'BTC', 'VWRA')." },
        priceSource: {
          type: "string",
          enum: [
            "auto",
            "fiat_fx",
            "manual",
            "coingecko",
            "coinmarketcap",
            "binance_public",
            "twelve_data",
            "alpha_vantage",
            "finnhub",
            "metals_dev",
            "yahoo_finance",
          ],
        },
        priceTicker: { type: "string", description: "API ticker/code to test." },
        priceUnit: { type: "string", enum: ["toz", "g", "kg"] },
      },
      required: ["symbol"],
    },
  },
  {
    name: "aegis_create_backup",
    description: "Create a cloud restore point backup in Aegis before making bulk master data or holding edits.",
    inputSchema: {
      type: "object",
      properties: {
        label: { type: "string", description: "Human-readable backup label." },
        reason: { type: "string", description: "Optional reason tag (default: 'mcp_manual')." },
      },
    },
  },
  {
    name: "aegis_list_backups",
    description: "List recent cloud restore points stored in Aegis.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Maximum number of recent backups to return (default: 15).",
        },
      },
    },
  },
  {
    name: "aegis_restore_backup",
    description: "Restore Master Data and Holdings from a specific cloud backup ID (automatically creates a safety backup first).",
    inputSchema: {
      type: "object",
      properties: {
        backupId: { type: "string", description: "Backup ID from aegis_list_backups." },
      },
      required: ["backupId"],
    },
  },
];
