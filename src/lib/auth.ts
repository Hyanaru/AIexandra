import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function isAuthorized(request?: Request) {
  const token = process.env.APP_TOKEN || "";
  if (!token) return false;
  const jar = await cookies();
  if (jar.get("alexandra_session")?.value === token) return true;
  if (!request) return false;
  const url = new URL(request.url);
  return url.searchParams.get("token") === token;
}

export function unauthorized() {
  return NextResponse.json({ error: "Serve il codice di accesso." }, { status: 401 });
}

export function missingToken() {
  return NextResponse.json({ error: "Manca APP_TOKEN nel file .env." }, { status: 503 });
}
