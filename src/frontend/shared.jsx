import React from 'react';
import { Box, Heading, Inline, Lozenge, Stack, Tag, TagGroup, Text, Tooltip, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';
import { STATUS } from '../core/readiness.js';
import { FRAMEWORKS, FRAMEWORK_KEYS } from '../core/library.js';
import { formatDate } from '../core/dates.js';

export const AGENT = { type: 'forge', agentKey: 'fieldwork-agent', agentName: 'Fieldwork' };

export const SLICE_LOZENGE = {
  covered: { appearance: 'success', mark: '✓', text: 'covered' },
  gap: { appearance: 'removed', mark: '✗', text: 'no evidence' },
  due: { appearance: 'moved', mark: '…', text: 'due now' },
  upcoming: { appearance: 'default', mark: '·', text: 'upcoming' },
};

export const OUTCOME_LOZENGE = {
  pass: { appearance: 'success', text: 'Pass' },
  fail: { appearance: 'removed', text: 'Exception' },
  unknown: { appearance: 'moved', text: 'Not checked' },
  skipped: { appearance: 'default', text: 'N/A' },
};

export const card = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
});

export const tile = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  minWidth: '150px',
});

export const warnBox = xcss({ padding: 'space.100', borderRadius: 'border.radius', backgroundColor: 'color.background.warning' });
export const section = xcss({ paddingBlock: 'space.150' });

/** Calls a resolver and normalizes errors: returns { ok, data } or { ok: false, error }. */
export async function call(name, payload) {
  try {
    const res = await invoke(name, payload);
    if (!res?.ok) return { ok: false, error: res?.error ?? 'Something went wrong.' };
    return { ok: true, data: res.data };
  } catch {
    return { ok: false, error: 'Fieldwork could not reach its backend. Please retry.' };
  }
}

export function StatusLozenge({ status, bold = false }) {
  const s = STATUS[status] ?? STATUS.notDue;
  return (
    <Lozenge appearance={s.appearance} isBold={bold}>
      {s.label}
    </Lozenge>
  );
}

export function Stat({ label, value, hint }) {
  return (
    <Box xcss={tile}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">
          {label}
        </Text>
        <Heading size="large">{String(value)}</Heading>
        {hint ? (
          <Text size="small" color="color.text.subtlest">
            {hint}
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
}

export function Timeline({ slices }) {
  if (!slices?.length) return null;
  return (
    <Inline space="space.075" shouldWrap>
      {slices.map((s) => {
        const l = SLICE_LOZENGE[s.state];
        return (
          <Tooltip key={s.label} content={`${s.range}: ${l.text}${s.state === 'due' && s.daysLeft !== null ? `, ${s.daysLeft} days left` : ''}`}>
            <Lozenge appearance={l.appearance}>{`${s.label} ${l.mark}`}</Lozenge>
          </Tooltip>
        );
      })}
    </Inline>
  );
}

/** Compact coverage for tables: "✓ ✓ ✗ …". */
export function marks(slices) {
  return (slices ?? []).map((s) => SLICE_LOZENGE[s.state].mark).join(' ');
}

export function Mappings({ mappings, frameworks = FRAMEWORK_KEYS }) {
  const tags = FRAMEWORK_KEYS.filter((f) => frameworks.includes(f)).flatMap((f) => (mappings?.[f] ?? []).map((ref) => `${FRAMEWORKS[f].label} ${ref}`));
  if (!tags.length) return null;
  return (
    <TagGroup>
      {tags.map((t) => (
        <Tag key={t} text={t} />
      ))}
    </TagGroup>
  );
}

export function SectionTitle({ children, count }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Heading size="xsmall">{children}</Heading>
      {count !== undefined && count !== null ? <Lozenge>{String(count)}</Lozenge> : null}
    </Inline>
  );
}

export const dateLabel = (iso) => formatDate(iso) || '—';
