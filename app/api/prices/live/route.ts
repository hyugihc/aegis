import { resolveLivePrices, type LivePriceRequestBody } from "@/lib/prices/live-engine";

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
