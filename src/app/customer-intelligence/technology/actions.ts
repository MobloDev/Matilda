"use server";

// Server Actions for the Customer Intelligence "Technology" tab
// (docs/customer-intelligence.md "Technology profile"). Same
// suggested/verified pattern as Insight review (customer-intelligence/actions.ts):
// a MATILDA-suggested row is never silently treated as confirmed — a human
// has to Verify it (as-is) or Edit & Verify it (correcting it first).

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";

function revalidateTechnologyPage() {
  revalidatePath("/customer-intelligence/technology");
}

// Adds a system a human already knows to be true — created straight into
// VERIFIED/HUMAN, since there is no suggestion here to confirm.
export async function addTechnologySystem(formData: FormData) {
  const account = await prisma.account.findFirst();
  if (!account) return;

  const category = String(formData.get("category") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!category || !name) return;

  const managedInternally = formData.get("managedInternally") === "on";
  const partnerName = String(formData.get("partnerName") ?? "").trim();
  const comment = String(formData.get("comment") ?? "").trim();

  await prisma.technologySystem.create({
    data: {
      accountId: account.id,
      category: category as never,
      name,
      managedInternally,
      partnerName: managedInternally ? null : partnerName || null,
      comment: comment || null,
      status: "VERIFIED",
      originType: "HUMAN",
    },
  });

  revalidateTechnologyPage();
}

// Edits any field. If the row was still SUGGESTED, saving an edit is also
// how a human confirms it — matching editAndAcceptInsight's "Edit & Accept"
// behaviour, so correcting a MATILDA guess and verifying it is one step.
export async function updateTechnologySystem(formData: FormData) {
  const id = String(formData.get("id"));
  const account = await prisma.account.findFirst();
  if (!id || !account) return;

  const existing = await prisma.technologySystem.findUnique({ where: { id } });
  if (!existing) return;

  const category = String(formData.get("category") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!category || !name) return;

  const managedInternally = formData.get("managedInternally") === "on";
  const partnerName = String(formData.get("partnerName") ?? "").trim();
  const comment = String(formData.get("comment") ?? "").trim();

  await prisma.technologySystem.update({
    where: { id },
    data: {
      category: category as never,
      name,
      managedInternally,
      partnerName: managedInternally ? null : partnerName || null,
      comment: comment || null,
      ...(existing.status === "SUGGESTED"
        ? {
            status: "VERIFIED" as const,
            verifiedBy: account.accountManager,
            verifiedAt: new Date(),
          }
        : {}),
    },
  });

  revalidateTechnologyPage();
}

// "Verify" as-is: the MATILDA suggestion is already correct, nothing to
// edit — just confirm it. Mirrors acceptInsight.
export async function verifyTechnologySystem(formData: FormData) {
  const id = String(formData.get("id"));
  const account = await prisma.account.findFirst();
  if (!id || !account) return;

  await prisma.technologySystem.update({
    where: { id },
    data: {
      status: "VERIFIED",
      verifiedBy: account.accountManager,
      verifiedAt: new Date(),
    },
  });

  revalidateTechnologyPage();
}
