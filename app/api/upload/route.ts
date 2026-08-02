// ログファイルの D&D アップロード (ad-hoc 一次切り分け用)。
// syslog / auth.log / nginx access.log などをその場で解析するために使う。
import type { NextRequest } from "next/server";
import { ingestLine } from "@/lib/agents/pipeline";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "file フィールド (multipart/form-data) が必要です" }, { status: 400 });
  }

  const text = await file.text();
  const hostFromForm = form.get("host");
  const hostHint =
    (typeof hostFromForm === "string" && hostFromForm.trim()) ||
    file.name.replace(/\.(log|txt)(\.gz)?$/i, "") ||
    "upload";

  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let accepted = 0;
  for (const line of lines) {
    await ingestLine(hostHint, "upload", line);
    accepted++;
  }

  return Response.json({ accepted, filename: file.name, host: hostHint });
}
