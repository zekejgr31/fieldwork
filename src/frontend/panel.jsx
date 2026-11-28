import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, DatePicker, Inline, Label, Lozenge, SectionMessage, Select, Spinner, Stack, Text } from '@forge/react';
import { rovo } from '@forge/bridge';
import { ATTRIBUTES } from '../core/attributes.js';
import { actorLabel } from '../core/control.js';
import { toIsoDate } from '../core/dates.js';
import { AGENT, SectionTitle, call, card, dateLabel } from './shared.jsx';

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [control, setControl] = useState(null);
  const [date, setDate] = useState('');

  const run = useCallback(async (name, payload) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await call(name, payload);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return null;
    }
    setData((prev) => ({ ...(prev ?? {}), ...res.data }));
    return res.data;
  }, []);

  useEffect(() => {
    run('issue', {});
  }, [run]);

  if (!data && !error) return <Spinner label="Loading audit evidence" />;
  if (!data) {
    return (
      <SectionMessage appearance="error" title="Fieldwork could not load">
        <Text>{error}</Text>
        <Button onClick={() => run('issue', {})}>Retry</Button>
      </SectionMessage>
    );
  }

  const { issue, linkedTo, sampledIn, controls, canEdit, period } = data;
  const linkedIds = new Set(linkedTo.map((l) => l.controlId));
  const options = controls.filter((c) => !linkedIds.has(c.id)).map((c) => ({ label: `${c.id} ${c.name}`, value: c.id }));
  const resolved = toIsoDate(issue.resolved);

  const link = async () => {
    const res = await run('linkEvidence', { controlId: control.value, evidenceDate: date || undefined });
    if (res) {
      setNotice(res.added === false ? 'Already linked to that control.' : `Linked to ${control.label}.`);
      setControl(null);
      setDate('');
    }
  };

  return (
    <Stack space="space.200">
      {error ? (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {notice ? (
        <SectionMessage appearance="success">
          <Text>{notice}</Text>
        </SectionMessage>
      ) : null}

      {!controls.length ? (
        <Text color="color.text.subtle">No audit controls yet. Open Fieldwork from the Apps menu to load the starter library.</Text>
      ) : null}

      {linkedTo.length ? (
        <Stack space="space.075">
          <SectionTitle count={linkedTo.length}>Audit evidence for</SectionTitle>
          {linkedTo.map((l) => (
            <Box key={l.evidenceId} xcss={card}>
              <Stack space="space.050">
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <Lozenge appearance="success">{l.controlId}</Lozenge>
                  <Text weight="medium">{l.controlName}</Text>
                </Inline>
                <Text size="small" color="color.text.subtle">
                  {`${l.slice ? `${l.slice} · ` : ''}dated ${dateLabel(l.evidenceDate)} · ${actorLabel(l.by)}`}
                </Text>
                {canEdit ? (
                  <Inline>
                    <Button appearance="subtle" spacing="compact" isDisabled={busy} onClick={() => run('unlinkEvidence', { controlId: l.controlId, evidenceId: l.evidenceId })}>
                      Remove
                    </Button>
                  </Inline>
                ) : null}
              </Stack>
            </Box>
          ))}
        </Stack>
      ) : null}

      {sampledIn.length ? (
        <Stack space="space.075">
          <SectionTitle count={sampledIn.length}>Sampled in control tests</SectionTitle>
          {sampledIn.map((s) => (
            <Box key={s.controlId} xcss={card}>
              <Stack space="space.050">
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <Lozenge appearance={s.exception ? 'removed' : 'success'}>{s.exception ? 'Exception' : 'Pass'}</Lozenge>
                  <Text weight="medium">{`${s.controlId} ${s.controlName}`}</Text>
                </Inline>
                {s.outcomes
                  .filter((o) => o.outcome === 'fail')
                  .map((o) => (
                    <Text key={o.attribute} size="small">{`${ATTRIBUTES[o.attribute]?.label}: ${o.reason}`}</Text>
                  ))}
                <Text size="small" color="color.text.subtlest">{`Tested ${dateLabel(s.at?.slice(0, 10))} · seed ${s.seed}`}</Text>
              </Stack>
            </Box>
          ))}
        </Stack>
      ) : null}

      {controls.length && options.length ? (
        <Stack space="space.100">
          <SectionTitle>Use as audit evidence</SectionTitle>
          <Select inputId="fw-panel-control" placeholder="Pick a control" options={options} value={control} onChange={setControl} />
          <Stack space="space.050">
            <Label labelFor="fw-panel-date">Evidence date</Label>
            <DatePicker id="fw-panel-date" value={date} placeholder={resolved ? `Resolved ${dateLabel(resolved)}` : 'When it operated'} onChange={setDate} />
          </Stack>
          <Inline space="space.100">
            <Button appearance="primary" isDisabled={busy || !control} onClick={link}>
              Link evidence
            </Button>
            <Button
              isDisabled={busy}
              onClick={async () => {
                const noRovo = "Rovo isn't available on this site, so the Fieldwork agent can't open here.";
                try {
                  if (!(await rovo.isEnabled())) return setError(noRovo);
                  await rovo.open({ ...AGENT, prompt: `Which audit control could ${issue.key} be evidence for? Explain why, but do not link it until I confirm.` });
                } catch {
                  setError(noRovo);
                }
              }}
            >
              Ask Fieldwork
            </Button>
          </Inline>
          <Text size="small" color="color.text.subtlest">
            {`Counts toward ${period.label} when the evidence date falls inside it. Labels such as fw-access-review link work items automatically.`}
          </Text>
        </Stack>
      ) : null}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
