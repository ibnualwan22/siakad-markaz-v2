export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth";

export async function POST() {
  try {
    await destroySession();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Civitas logout error:", error);
    return NextResponse.json({ error: "Gagal logout" }, { status: 500 });
  }
}
