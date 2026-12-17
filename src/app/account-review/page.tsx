// /account-review opens the open Review if there is one, otherwise the most
// recent. If none exists yet, it offers to prepare the first.

import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { prisma } from "@/lib/prisma";
import { prepareReview } from "./actions";

// Without this, Next.js could decide the redirect once at build time.
export const dynamic = "force-dynamic";

export default async function AccountReviewIndexPage() {
  const account = await prisma.account.findFirst({
    include: { reviews: { orderBy: { reviewPeriodEnd: "desc" } } },
  });
  const review =
    account?.reviews.find((r) => r.status !== "FINALISED") ??
    account?.reviews[0];
  if (review) redirect(`/account-review/${review.id}`);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-6 py-12 sm:px-10">
      <Link
        href="/"
        className="text-sm font-medium text-brand-ink hover:underline"
      >
        ← Back to Account Overview
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Account Review</h1>
      {account ? (
        <>
          <p className="text-ink/80">
            No Account Review has been prepared yet.
          </p>
          <ActionForm
            action={prepareReview}
            submitLabel="Prepare Account Review"
            primary
          >
            <input type="hidden" name="accountId" value={account.id} />
          </ActionForm>
        </>
      ) : (
        <p className="text-ink/80">
          No Account found. Run <code>npm run seed</code> to load the demo
          scenario.
        </p>
      )}
    </main>
  );
}
