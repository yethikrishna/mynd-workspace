import { createFileRoute } from "@tanstack/react-router";
import { getStartSessionUser } from "@/src/server/auth.server";
import { getStartMailProvider } from "@/src/server/mail-provider.server";

export const Route = createFileRoute("/api/mail/attachments/$id")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const user = await getStartSessionUser();
        if (!user) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        const url = new URL(request.url);
        const filename = url.searchParams.get("filename") ?? "attachment";
        const provider = await getStartMailProvider(
          user,
          url.searchParams.get("account"),
        );
        const file = await provider.getAttachment(params.id, filename);
        if (!file) {
          return Response.json({ error: "Not found" }, { status: 404 });
        }
        const safeFilename = file.filename.replace(/["\r\n]/g, "");
        const body = new ArrayBuffer(file.bytes.byteLength);
        new Uint8Array(body).set(file.bytes);
        return new Response(body, {
          headers: {
            "Content-Type": file.mimeType,
            "Content-Disposition": `attachment; filename="${safeFilename}"`,
            "Cache-Control": "private, no-store",
          },
        });
      },
    },
  },
});
