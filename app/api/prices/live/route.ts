import { DEFAULT_USD_IDR_RATE } from "@/lib/portfolio";
import { getUsdIdrRate, resolveLivePrices, type LivePriceRequestBody } from "@/lib/prices/live-engine";

export async function GET() {
  try {
    const rate = await getUsdIdrRate().catch(() => null);
    return Response.json({
      usdIdrRate: rate && rate > 0 ? rate : DEFAULT_USD_IDR_RATE,
      live: Boolean(rate && rate > 0),
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json(
      {
        usdIdrRate: DEFAULT_USD_IDR_RATE,
        live: false,
        error: error instanceof Error ? error.message : "Failed to load USD/IDR rate.",
      },
      { status: 200 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as LivePriceRequestBody;
    const result = await resolveLivePrices(body);
    return Response.json(result);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Live price request failed." },
      { status: 502 },
    );
  }
}
