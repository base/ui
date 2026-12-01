import { cn } from '../../components/ui/cn';
import { EmptyState } from '../../components/ui/EmptyState';
import { Text } from '../../components/ui/Text';
import { WORK_CATEGORIES, WORK_STATUSES } from '../snapshot.mjs';
import type { Area, Link, WorkCategory, WorkItem } from '../snapshot.mjs';
import { Info } from './Info';

// Status labels follow Linear's project states.
const STATUS: Record<string, string> = { 'in-progress': 'In progress', planned: 'Planned', done: 'Completed', discarded: 'Discarded' };
const DOT: Record<string, string> = { 'in-progress': 'bg-bds-blue-60', planned: 'bg-bds-yellow-50', done: 'bg-bds-green-60', discarded: 'bg-bds-gray-40' };
// Older entries name an area instead of a category.
const CATEGORY: Record<Area, WorkCategory> = { da: 'DA', execution: 'Execution', state: 'Disk', networking: 'Infra' };

// Links in the entry's order, then its Linear project and evidence when an older entry carries them.
const linksOf = (w: WorkItem): Link[] => {
  const links = [...(w.links ?? [])];
  if (w.linear && !links.some((l) => l.url === w.linear!.url)) links.push({ label: 'Linear', url: w.linear.url });
  if (w.evidence && !links.some((l) => l.url === w.evidence!.url)) links.push(w.evidence);
  return links;
};

function Links({ links, className }: { links: Link[]; className?: string }) {
  return (
    <span className={cn('whitespace-nowrap text-[12px]', className)}>
      {links.map((l, i) => (
        <span key={l.url}>
          {i > 0 ? ' · ' : null}
          <a className="underline" href={l.url} target="_blank" rel="noreferrer">{l.label}</a>
        </span>
      ))}
    </span>
  );
}

const MajorBadge = () => (
  <span className="rounded bg-bds-blue-0 px-1.5 py-px text-[10.5px] font-[600] uppercase tracking-wide text-bds-blue-70 dark:bg-white/10 dark:text-bds-blue-30">Major</span>
);

function Featured({ w, category }: { w: WorkItem; category?: WorkCategory }) {
  const links = linksOf(w);
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-bds-gray-10 p-4 dark:border-white/10">
      <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-bds-gray-60">
        {category ? `${category} ·` : null}
        <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT[w.status])} aria-hidden="true" />
        {STATUS[w.status]}
      </span>
      <span className="text-[15px] font-[600]">{w.title}</span>
      {w.owner ? <span className="text-[12px] text-bds-gray-60">Lead: {w.owner}</span> : null}
      {w.why ? <span>{w.why}</span> : null}
      {links.length ? <Links links={links} className="mt-1" /> : null}
    </div>
  );
}

function Item({ w }: { w: WorkItem }) {
  const effect = w.effect ?? w.expected ?? null;
  const about = [w.hypothesis && `Hypothesis: ${w.hypothesis}`, w.change && `Change: ${w.change}`, `Owner: ${w.owner ?? 'none assigned'}`].filter(Boolean);
  const links = linksOf(w);
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-t border-bds-gray-10 py-2 dark:border-white/10">
      <span className="inline-flex items-center gap-1.5">
        <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT[w.status])} title={STATUS[w.status]} aria-label={STATUS[w.status]} role="img" />
        <span className={cn(w.status === 'discarded' && 'text-bds-gray-60 line-through')}>{w.title}</span>
        {w.major ? <MajorBadge /> : null}
        <Info label={`About ${w.title}`}>{about.join(' ')}</Info>
        {w.owner ? <span className="text-bds-gray-60">· {w.owner}</span> : null}
      </span>
      <Links links={links} className="row-span-2 self-center" />
      <span className="pl-3.5 text-[12px] text-bds-gray-60">{effect ?? 'not measured yet'}</span>
    </li>
  );
}

// Major entries (not discarded) are featured as cards above the groups. Then one collapsible group per
// category, in WORK_CATEGORIES order; groups with entries start open. Within a group: major entries first,
// then in progress, planned, done and discarded; entries with any other status are not shown.
export function Work({ work }: { work: WorkItem[] }) {
  const rank = (w: WorkItem) => (w.major ? 0 : WORK_STATUSES.length) + WORK_STATUSES.indexOf(w.status);
  const shown = work.filter((w) => WORK_STATUSES.includes(w.status)).toSorted((a, b) => rank(a) - rank(b));
  const categoryOf = (w: WorkItem) => w.category ?? (w.area ? CATEGORY[w.area] : undefined);
  const groups = WORK_CATEGORIES.map((c) => ({ category: c, items: shown.filter((w) => categoryOf(w) === c) }));
  const featured = shown.filter((w) => w.major && w.status !== 'discarded');
  return (
    <section className="flex flex-col gap-3">
      <Text as="h2" variant="headline">Work log</Text>
      {shown.length === 0 ? (
        <EmptyState description="No work in progress or planned for this snapshot." />
      ) : (
        <>
          {featured.length ? (
            <div className="grid gap-2.5 text-[13px] sm:grid-cols-2">
              {featured.map((w) => <Featured key={w.title} w={w} category={categoryOf(w)} />)}
            </div>
          ) : null}
          <div className="flex flex-col gap-2 text-[13px]">
            {groups.map(({ category, items }) => {
              const counts = WORK_STATUSES.map((s) => [s, items.filter((w) => w.status === s).length] as const).filter(([, n]) => n > 0);
              return (
                <details key={category} open={items.length > 0} className="rounded-lg border border-bds-gray-10 dark:border-white/10">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-20 font-[600]">{category}</span>
                    <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-bds-gray-10 dark:bg-white/10" aria-hidden="true">
                      {counts.map(([s, n]) => <span key={s} className={DOT[s]} style={{ width: `${(n / items.length) * 100}%` }} />)}
                    </span>
                    <span className="text-bds-gray-60">{counts.length ? counts.map(([s, n]) => `${n} ${STATUS[s].toLowerCase()}`).join(' · ') : 'no entries'}</span>
                  </summary>
                  <div className="px-3.5 pb-2">
                    {items.length ? <ul>{items.map((w) => <Item key={w.title} w={w} />)}</ul> : <p className="py-2 text-[12px] italic text-bds-gray-60">No {category} work logged yet.</p>}
                  </div>
                </details>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
