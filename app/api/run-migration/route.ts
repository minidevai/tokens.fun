import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";

export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`ALTER TABLE deployed_tokens ADD COLUMN IF NOT EXISTS custom_slug text UNIQUE`;
    return NextResponse.json({ success: true, message: "Migration applied: custom_slug column added" });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Migration failed" },
      { status: 500 }
    );
  }
}
