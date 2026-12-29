import { findFirstImage, getPublicPage } from "../../../lib/notion";

type RouteContext = {
  params: Promise<{
    pageId: string;
  }>;
};

export async function GET(
  _request: Request,
  context: RouteContext
) {
  try {
    const { pageId } =
      await context.params;

    // Recheck visibility before consulting the signed URL cache.
    const access = await getPublicPage(pageId);
    if (!access) return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

    /*
     * ขอ signed URL จาก Notion
     *
     * findFirstImage()
     * มี server-side cache และ
     * request deduplication อยู่แล้ว
     */
    const imageUrl =
      access.content === "legacy"
        ? await findFirstImage(access.page.id)
        : access.content.find(block => block.imageUrl)?.imageUrl;

    if (!imageUrl) {
      return new Response(
        "Image not found",
        {
          status: 404,
        }
      );
    }

    /*
     * ดึงไฟล์จริงจาก signed URL
     *
     * ไม่ cache signed URL โดยตรง
     */
    const imageResponse =
      await fetch(
        imageUrl,
        {
          cache: "no-store",
        }
      );

    if (!imageResponse.ok) {
      console.error(
        "Notion image fetch failed:",
        {
          pageId,
          status:
            imageResponse.status,
        }
      );

      /*
       * ถ้า signed URL ใช้ไม่ได้
       * ให้ลบ cache เพื่อให้ request
       * ครั้งถัดไปขอ URL ใหม่
       */
      return new Response(
        "Failed to fetch image",
        {
          status: 502,
        }
      );
    }

    const contentType =
      imageResponse.headers.get(
        "content-type"
      ) ?? "image/jpeg";

    return new Response(
      imageResponse.body,
      {
        status: 200,
        headers: {
          "Content-Type":
            contentType,

          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (error) {
    console.error(
      "Prompt image error:",
      error
    );

    return new Response(
      "Failed to load image",
      {
        status: 500,
      }
    );
  }
}