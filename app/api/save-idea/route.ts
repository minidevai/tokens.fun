import { NextRequest, NextResponse } from "next/server";

const MINIDEV_API_URL = process.env.MINIDEV_INTERNAL_API_URL || process.env.NEXT_PUBLIC_MINIDEV_INTERNAL_API_URL || "https://api.minidev.fun";
const MINIDEV_API_KEY = process.env.MINIDEV_INTERNAL_API_KEY || process.env.NEXT_PUBLIC_MINIDEV_INTERNAL_API_KEY || "";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const res = await fetch(`${MINIDEV_API_URL}/api/internal/idea`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-api-key": MINIDEV_API_KEY,
      },
      body: JSON.stringify(body),
    });

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      console.error("Backend returned non-JSON:", text.slice(0, 200));
      return NextResponse.json(
        { error: text || "Backend returned invalid response" },
        { status: res.status || 502 }
      );
    }

    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Failed to save idea:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save idea" },
      { status: 500 }
    );
  }
}
