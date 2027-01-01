import { NextResponse } from "next/server";
import { getPromptVaultPage, InvalidPromptCursorError, PromptSearchTimeoutError } from "../../lib/notion";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const theme = searchParams.get("theme") || searchParams.get("category");
  const year = searchParams.get("year");
  const tag = searchParams.get("tag");
  const cursor = searchParams.get("cursor")?.trim() || null;
  const query = searchParams.get("q")?.trim() || null;

  if (
    [theme, year, tag].some(value => (value?.length ?? 0) > 100) ||
    (cursor?.length ?? 0) > 500 ||
    (query?.length ?? 0) > 200
  ) {
    return NextResponse.json(
      { error: "Invalid gallery query" },
      { status: 400 }
    );
  }

  try {
    const page = await getPromptVaultPage({ theme, year, tag, cursor, query });

    return NextResponse.json(page, {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    if (error instanceof InvalidPromptCursorError) {
      return NextResponse.json({ error: "Invalid gallery cursor" }, { status: 400 });
    }
    if (error instanceof PromptSearchTimeoutError) {
      return NextResponse.json({ error: "Search timed out. Please try again." }, { status: 504 });
    }
    console.error("Prompt gallery API error:", error);

    return NextResponse.json(
      { error: "Failed to load prompts" },
      { status: 502 }
    );
  }
}
