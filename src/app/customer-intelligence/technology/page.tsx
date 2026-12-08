import { prisma } from "@/lib/prisma";
import {
  Badge,
  CheckboxField,
  FormDisclosure,
  Section,
  SelectField,
  Tabs,
  TextAreaField,
  TextField,
} from "@/components/ui";
import {
  CI_TABS,
  TECHNOLOGY_CATEGORY_LABEL,
  TECHNOLOGY_SYSTEM_CATEGORIES,
} from "@/lib/customer-intelligence";
import {
  addTechnologySystem,
  updateTechnologySystem,
  verifyTechnologySystem,
} from "./actions";

const CATEGORY_OPTIONS = Object.entries(TECHNOLOGY_CATEGORY_LABEL).map(
  ([value, label]) => ({ value, label }),
);

const categoryRank: Record<string, number> = {
  CORE_SYSTEM: 0,
  WEB: 1,
  ECOMMERCE: 2,
  AI: 3,
};

export default async function TechnologyPage() {
  const account = await prisma.account.findFirst({
    include: {
      technologySystems: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!account) {
    return (
      <p className="text-sm text-ink/70">
        No Account found. Run <code>npm run seed</code> to load the demo
        scenario.
      </p>
    );
  }

  const systemRows = account.technologySystems
    .filter((row) =>
      (TECHNOLOGY_SYSTEM_CATEGORIES as readonly string[]).includes(
        row.category,
      ),
    )
    .sort((a, b) => categoryRank[a.category] - categoryRank[b.category]);

  const infrastructureRows = account.technologySystems.filter(
    (row) => row.category === "INFRASTRUCTURE",
  );

  return (
    <div className="flex flex-col gap-8">
      <Tabs tabs={CI_TABS} active="/customer-intelligence/technology" />

      <FormDisclosure label="+ Add system">
        <form
          action={addTechnologySystem}
          className="flex flex-col gap-3"
        >
          <SelectField
            name="category"
            label="Category"
            options={CATEGORY_OPTIONS}
            required
          />
          <TextField name="name" label="System / platform name" required />
          <CheckboxField name="managedInternally" label="Managed internally" />
          <TextField
            name="partnerName"
            label="Partner (leave blank if managed internally)"
          />
          <TextAreaField name="comment" label="Comment" />
          <button
            type="submit"
            className="w-fit rounded border border-border px-3 py-1.5 text-sm font-medium "
          >
            Add
          </button>
        </form>
      </FormDisclosure>

      <Section title="Key Systems">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs uppercase text-ink/70 ">
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">System</th>
                <th className="py-2 pr-3">Partner / Internal</th>
                <th className="py-2 pr-3">Comment</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">&nbsp;</th>
              </tr>
            </thead>
            <tbody>
              {systemRows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-border/40 align-top last:border-0"
                >
                  <td className="py-2 pr-3">
                    <Badge>{TECHNOLOGY_CATEGORY_LABEL[row.category]}</Badge>
                  </td>
                  <td className="py-2 pr-3 font-medium">{row.name}</td>
                  <td className="py-2 pr-3">
                    {row.managedInternally ? (
                      <Badge>Internal</Badge>
                    ) : (
                      row.partnerName || "—"
                    )}
                  </td>
                  <td className="py-2 pr-3 text-ink/80">
                    {row.comment || "—"}
                    {row.status === "SUGGESTED" && row.rationale && (
                      <p className="mt-1 text-xs text-ink/70">
                        Why MATILDA suggests this: {row.rationale}
                      </p>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {row.status === "SUGGESTED" ? (
                      <Badge>Suggested by MATILDA</Badge>
                    ) : (
                      <Badge>Verified</Badge>
                    )}
                    {row.status === "VERIFIED" && row.verifiedBy && (
                      <p className="mt-1 text-xs text-ink/70">
                        by {row.verifiedBy}
                        {row.verifiedAt &&
                          ` · ${row.verifiedAt.toLocaleDateString()}`}
                      </p>
                    )}
                  </td>
                  <td className="py-2">
                    <TechnologyRowActions row={row} />
                  </td>
                </tr>
              ))}
              {systemRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-4 text-sm text-ink/70">
                    No systems recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Infrastructure">
        <ul className="flex flex-col gap-3">
          {infrastructureRows.map((row) => (
            <li key={row.id} className="rounded-lg border border-border p-4 ">
              <div className="flex flex-wrap items-center gap-2">
                {row.status === "SUGGESTED" ? (
                  <Badge>Suggested by MATILDA</Badge>
                ) : (
                  <Badge>Verified</Badge>
                )}
                {row.managedInternally ? (
                  <Badge>Internal</Badge>
                ) : (
                  row.partnerName && <Badge>{row.partnerName}</Badge>
                )}
              </div>
              <p className="mt-2 font-medium">{row.name}</p>
              {row.comment && (
                <p className="mt-1 text-sm text-ink/80">{row.comment}</p>
              )}
              {row.status === "SUGGESTED" && row.rationale && (
                <p className="mt-2 text-xs text-ink/70">
                  Why MATILDA suggests this: {row.rationale}
                </p>
              )}
              {row.status === "VERIFIED" && row.verifiedBy && (
                <p className="mt-2 text-xs text-ink/70">
                  Verified by {row.verifiedBy}
                  {row.verifiedAt &&
                    ` · ${row.verifiedAt.toLocaleDateString()}`}
                </p>
              )}
              <div className="mt-3">
                <TechnologyRowActions row={row} />
              </div>
            </li>
          ))}
          {infrastructureRows.length === 0 && (
            <p className="text-sm text-ink/70">
              No infrastructure recorded yet.
            </p>
          )}
        </ul>
      </Section>
    </div>
  );
}

// Shared row controls: a plain "Verify" button for a MATILDA suggestion
// that's already correct, plus an "Edit" form that doubles as "Edit &
// Verify" when the row is still SUGGESTED (see updateTechnologySystem).
function TechnologyRowActions({
  row,
}: {
  row: {
    id: string;
    category: string;
    name: string;
    managedInternally: boolean;
    partnerName: string | null;
    comment: string | null;
    status: string;
  };
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {row.status === "SUGGESTED" && (
        <form action={verifyTechnologySystem}>
          <input type="hidden" name="id" value={row.id} />
          <button
            type="submit"
            className="rounded border border-border px-2.5 py-1 text-xs font-medium "
          >
            Verify
          </button>
        </form>
      )}
      <FormDisclosure
        label={row.status === "SUGGESTED" ? "Edit & Verify" : "Edit"}
      >
        <form action={updateTechnologySystem} className="flex flex-col gap-3">
          <input type="hidden" name="id" value={row.id} />
          <SelectField
            name="category"
            label="Category"
            defaultValue={row.category}
            options={CATEGORY_OPTIONS}
            required
          />
          <TextField
            name="name"
            label="System / platform name"
            defaultValue={row.name}
            required
          />
          <CheckboxField
            name="managedInternally"
            label="Managed internally"
            defaultChecked={row.managedInternally}
          />
          <TextField
            name="partnerName"
            label="Partner (leave blank if managed internally)"
            defaultValue={row.partnerName}
          />
          <TextAreaField
            name="comment"
            label="Comment"
            defaultValue={row.comment}
          />
          <button
            type="submit"
            className="w-fit rounded border border-border px-3 py-1.5 text-sm font-medium "
          >
            Save
          </button>
        </form>
      </FormDisclosure>
    </div>
  );
}
