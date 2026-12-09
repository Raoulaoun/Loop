import { NextResponse } from "next/server";
import { API_HELP } from "@/lib/links/api";

export function GET() {
  return NextResponse.json(API_HELP);
}
