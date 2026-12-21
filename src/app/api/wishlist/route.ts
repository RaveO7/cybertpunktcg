import { NextResponse } from "next/server";
import { recordMemberUsage } from "@/lib/audience/usage-events";
import { readJsonBody, wishlistSaveSchema } from "@/lib/api-schemas";
import { requireUser } from "@/lib/catalog";
import { loadWishlist, saveWishlistItem } from "@/lib/wishlist";
import { errorResponse, sessionRequired } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (!user) return sessionRequired(request);
  return NextResponse.json({ items: await loadWishlist(user.id) });
}

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (!user) return sessionRequired(request);
  const parsed = await readJsonBody(request, wishlistSaveSchema);
  if (!parsed.ok) return parsed.response;
  try {
    const { item, created } = await saveWishlistItem(user.id, parsed.data);
    if (created) await recordMemberUsage(request, user, { name: "wishlist-add", value: parsed.data.printingId });
    return NextResponse.json({ item });
  } catch (error) {
    return errorResponse(request, "wishlist-save", error, "common.saveFailed");
  }
}
