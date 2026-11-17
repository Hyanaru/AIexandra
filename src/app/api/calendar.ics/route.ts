import { NextResponse } from "next/server";
import { loadCasa } from "../../../../core/worker.mjs";
import { isAuthorized, missingToken, unauthorized } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!process.env.APP_TOKEN) return missingToken();
  if (!(await isAuthorized(request))) return unauthorized();
  const { actions } = loadCasa(process.env);
  return new NextResponse(actions.ics(), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": "inline; filename=aiexandra.ics",
    },
  });
}
