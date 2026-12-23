import { useEffect, useMemo, useState } from 'react';
import type { PacingRule, PacingStyle, Prize, PrizePreset, PrizeSlot } from '../core/types';
import { estimateRound, resolvePacing, setRankStyle, styleOf, validatePacing } from '../core/reveal/pacing';
import { ruleForRank } from '../core/reveal/timing';
import { applyTiers, buildEqualSlots, buildRevealSequence, cleanPrize, MAX_BATCH, resizeSlots, validatePlan, validatePrize } from '../core/round/prizePlan';
import { goldSalungLabel, sumPrizes } from '../core/format/prizeLabel';
import { deletePreset, listPresets, savePreset, type NewRoundInput } from '../db/repo';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { Modal } from '../components/Modal';
import { Button, Field, Segmented } from '../components/Button';
import { PrizeEditor } from '../components/PrizeEditor';
import { EstimateText, PacingEditor, PacingProblems, PacingStyleFields, usePacingLabel } from '../components/PacingEditor';
import { useToast } from '../components/Toast';
import ps from '../components/pacing.module.css';

const DEFAULT_PRIZE: Prize = { type: 'cash', cashAmount: 1000 };

export function PrepareModal({ onCancel, onReady }: { onCancel: () => void; onReady: (input: NewRoundInput) => void }) {
  const { t, num, lang, prize: label } = useT();
  const toast = useToast();
  const { db, eligible, ctx } = useAppData();
  const evSettings = ctx.event.settings;
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [single, setSingle] = useState<Prize>({ type: 'gold', goldQty: 1, goldUnit: 'salung' });
  const [n, setN] = useState(10);
  const [equal, setEqual] = useState(true);
  const [equalPrize, setEqualPrize] = useState<Prize>(DEFAULT_PRIZE);
  const [slots, setSlots] = useState<PrizeSlot[]>(() => buildEqualSlots(10, DEFAULT_PRIZE));
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [title, setTitle] = useState('');
  const [singlePacing, setSinglePacing] = useState<PacingStyle>(evSettings.defaultSinglePacing);
  const [batchPacing, setBatchPacing] = useState<PacingRule[]>(evSettings.defaultBatchPacing);
  const [tier, setTier] = useState<{ from: number; to: number; prize: Prize }>({ from: 1, to: 1, prize: { type: 'gold', goldQty: 1, goldUnit: 'baht' } });
  const [presets, setPresets] = useState<PrizePreset[]>([]);
  const [presetName, setPresetName] = useState('');

  useEffect(() => {
    void listPresets(db).then(setPresets);
  }, [db]);

  const finalSlots: PrizeSlot[] = useMemo(() => {
    if (mode === 'single') return [{ rank: 1, prize: cleanPrize(single) }];
    if (equal) return buildEqualSlots(n, cleanPrize(equalPrize));
    return resizeSlots(slots, n, DEFAULT_PRIZE).map((s) => ({ rank: s.rank, prize: cleanPrize(s.prize) }));
  }, [mode, single, equal, n, equalPrize, slots]);

  const validation = validatePlan(finalSlots, eligible.length);
  const notEnough = validation.errors.some((e) => e.code === 'notEnoughEligible');
  const badRanks = validation.errors.filter((e) => e.code === 'slotInvalid').map((e) => e.rank);
  const totals = sumPrizes(finalSlots.map((s) => s.prize));

  const setCount = (v: number) => {
    const c = Math.max(1, Math.min(MAX_BATCH, Math.floor(v) || 1));
    setN(c);
    setSlots((xs) => resizeSlots(xs, c, DEFAULT_PRIZE));
  };

  const count = finalSlots.length;
  const pacing: PacingRule[] = mode === 'single' ? [{ fromRank: 1, toRank: 1, ...singlePacing }] : resolvePacing(batchPacing, count);
  const pacingOk = validatePacing(pacing, count).ok;

  const ready = () =>
    onReady({
      mode,
      title: mode === 'batch' ? title : single.note,
      slots: finalSlots,
      revealSequence: mode === 'single' ? [1] : buildRevealSequence(finalSlots.length, order),
      equalPrize: mode === 'single' ? true : equal,
      pacing,
    });

  return (
    <Modal
      wide
      title={t('prepare.title')}
      onClose={onCancel}
      footer={
        <>
          <span className={notEnough ? 'danger' : 'muted'} style={{ marginRight: 'auto', alignSelf: 'center' }}>
            {notEnough ? t('prepare.notEnough', { count: finalSlots.length, eligible: eligible.length }) : t('prepare.eligibleInfo', { eligible: num(eligible.length), count: finalSlots.length })}
            {badRanks.length ? <span className="danger"> • {t('prepare.fixErrors', { ranks: badRanks.slice(0, 8).join(', ') })}</span> : null}
          </span>
          {mode === 'batch' && !pacingOk ? <PacingProblems rules={batchPacing} count={count} /> : null}
          <Button onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant="primary" size="large" disabled={!validation.ok || !pacingOk} onClick={ready}>
            {t('prepare.ready')}
          </Button>
        </>
      }
    >
      <div className="stack">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'single', label: t('prepare.single') },
            { value: 'batch', label: t('prepare.batch') },
          ]}
        />
        {mode === 'single' ? (
          <>
            <PrizeEditor value={single} onChange={setSingle} />
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <PacingStyleFields value={singlePacing} onChange={setSinglePacing} />
            </div>
            <div className="muted">
              <EstimateText estimate={estimateRound(pacing, 1, 'single', evSettings)} />
            </div>
          </>
        ) : (
          <div className="stack">
            <div className="row">
              <Field label={t('prepare.count')}>
                <input type="number" min={1} max={MAX_BATCH} value={n} style={{ width: 110 }} onChange={(e) => setCount(Number(e.target.value))} />
              </Field>
              <Field label={`${t('prepare.roundTitle')} ${t('common.optional')}`}>
                <input value={title} onChange={(e) => setTitle(e.target.value)} />
              </Field>
              <Field label={t('prepare.order')}>
                <select value={order} onChange={(e) => setOrder(e.target.value as 'desc' | 'asc')}>
                  <option value="desc">{t('prepare.order.desc')}</option>
                  <option value="asc">{t('prepare.order.asc')}</option>
                </select>
              </Field>
              {presets.length ? (
                <Field label={t('prepare.loadPreset')}>
                  <select
                    value=""
                    onChange={(e) => {
                      const p = presets.find((x) => x.id === e.target.value);
                      if (!p) return;
                      setN(p.slots.length);
                      setEqual(p.equalPrize);
                      setOrder(p.order);
                      setSlots(p.slots);
                      if (p.slots[0]) setEqualPrize(p.slots[0].prize);
                      setTitle(p.name);
                    }}
                  >
                    <option value="">—</option>
                    {presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.slots.length})
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
            </div>
            <Segmented
              value={equal ? 'equal' : 'rank'}
              onChange={(v) => {
                if (v === 'rank' && equal) setSlots(buildEqualSlots(n, equalPrize));
                setEqual(v === 'equal');
              }}
              options={[
                { value: 'equal', label: t('prepare.equal') },
                { value: 'rank', label: t('prepare.byRank') },
              ]}
            />
            {equal ? (
              <PrizeEditor value={equalPrize} onChange={setEqualPrize} />
            ) : (
              <>
                <div className="panel" style={{ padding: 14 }}>
                  <div className="muted" style={{ marginBottom: 8 }}>
                    {t('prepare.tier')}
                  </div>
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    <Field label={t('prepare.tierFrom')}>
                      <input type="number" min={1} max={n} style={{ width: 80 }} value={tier.from} onChange={(e) => setTier({ ...tier, from: Number(e.target.value) })} />
                    </Field>
                    <Field label={t('prepare.tierTo')}>
                      <input type="number" min={1} max={n} style={{ width: 80 }} value={tier.to} onChange={(e) => setTier({ ...tier, to: Number(e.target.value) })} />
                    </Field>
                    <div style={{ flex: 1, minWidth: 320 }}>
                      <PrizeEditor value={tier.prize} onChange={(p) => setTier({ ...tier, prize: p })} compact showNote={false} />
                    </div>
                    <Button disabled={validatePrize(tier.prize).length > 0} onClick={() => setSlots(applyTiers(resizeSlots(slots, n, DEFAULT_PRIZE), [{ ...tier, prize: cleanPrize(tier.prize) }]))}>
                      {t('prepare.tierApply')}
                    </Button>
                  </div>
                </div>
                <div style={{ maxHeight: 300, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 12 }}>
                  <table>
                    <thead>
                      <tr>
                        <th style={{ width: 70 }}>{t('field.rank')}</th>
                        <th>{t('field.prize')}</th>
                        <th>{t('pacing.column')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {resizeSlots(slots, n, DEFAULT_PRIZE).map((sl) => (
                        <SlotRow key={sl.rank} slot={sl} style={ruleForRank(pacing, sl.rank)} onStyle={(v) => setBatchPacing(setRankStyle(batchPacing, sl.rank, v))} invalid={badRanks.includes(sl.rank)} onChange={(p) => setSlots(resizeSlots(slots, n, DEFAULT_PRIZE).map((x) => (x.rank === sl.rank ? { rank: x.rank, prize: p } : x)))} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <div className="panel stack" style={{ padding: 14 }} data-pacing>
              <b>{t('pacing.title')}</b>
              <PacingEditor rules={batchPacing} onChange={setBatchPacing} count={count} />
              <div>
                <EstimateText estimate={estimateRound(pacing, count, 'batch', evSettings)} />
              </div>
            </div>
            <div className="row">
              <b>{t('prepare.totals')}:</b>
              <span>
                {t('prize.totals.cash')} ฿{num(totals.cash)}
              </span>
              <span className="gold">
                {t('prize.totals.gold')} {goldSalungLabel(totals.goldSalung, lang)}
                {totals.goldGram ? ` + ${num(totals.goldGram)} ${t('prize.unit.gram')}` : ''}
              </span>
              <span>
                {t('prize.totals.items')} {t('prize.totals.itemsCount', { count: totals.items })}
              </span>
            </div>
            <div className="row">
              <input placeholder={t('prepare.presetName')} value={presetName} onChange={(e) => setPresetName(e.target.value)} />
              <Button
                size="small"
                disabled={!presetName.trim() || finalSlots.some((s) => validatePrize(s.prize).length)}
                onClick={async () => {
                  await savePreset(db, { name: presetName.trim(), equalPrize: equal, order, slots: finalSlots });
                  setPresets(await listPresets(db));
                  setPresetName('');
                  toast(t('prepare.presetSaved'));
                }}
              >
                {t('prepare.savePreset')}
              </Button>
              {presets.map((p) => (
                <span key={p.id} className="badge badge-muted">
                  {p.name}
                  <button
                    type="button"
                    title={t('prepare.deletePreset')}
                    style={{ background: 'none', border: 0, cursor: 'pointer', color: 'inherit' }}
                    onClick={async () => {
                      await deletePreset(db, p.id);
                      setPresets(await listPresets(db));
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
        {mode === 'single' ? <div className="muted">{label(cleanPrize(single))}</div> : null}
      </div>
    </Modal>
  );
}

function SlotRow({ slot, invalid, onChange, style, onStyle }: { slot: PrizeSlot; invalid: boolean; onChange: (p: Prize) => void; style: PacingStyle | undefined; onStyle: (v: PacingStyle) => void }) {
  const { t, prize } = useT();
  const [edit, setEdit] = useState(false);
  const [editStyle, setEditStyle] = useState(false);
  const pacingLabel = usePacingLabel();
  const shown: PacingStyle = style ? styleOf(style) : { preset: 'quick', speedMultiplier: 1, advance: 'inherit' };
  return (
    <tr>
      <td>{slot.rank}</td>
      <td>
        {edit ? (
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              <PrizeEditor value={slot.prize} onChange={onChange} compact />
            </div>
            <Button size="small" onClick={() => setEdit(false)}>
              {t('common.ok')}
            </Button>
          </div>
        ) : (
          <span className={invalid ? 'danger' : ''} style={{ cursor: 'pointer' }} onClick={() => setEdit(true)}>
            {prize(slot.prize) || '—'} ✎
          </span>
        )}
      </td>
      <td>
        {editStyle ? (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <PacingStyleFields value={shown} onChange={onStyle} />
            <Button size="small" onClick={() => setEditStyle(false)}>
              {t('common.ok')}
            </Button>
          </div>
        ) : (
          <button type="button" className={ps.badge} title={t('pacing.editRank')} onClick={() => setEditStyle(true)}>
            {style ? pacingLabel(style) : '—'} ✎
          </button>
        )}
      </td>
    </tr>
  );
}
