import type { GoldUnit, Prize, PrizeType } from '../core/types';
import { validatePrize } from '../core/round/prizePlan';
import { useT } from '../i18n';
import { Button, Field, Segmented } from './Button';

/** Editor for one prize: cash / gold (with shortcuts) / item, plus an optional note. */
export function PrizeEditor({ value, onChange, compact, showNote = true }: { value: Prize; onChange: (p: Prize) => void; compact?: boolean; showNote?: boolean }) {
  const { t } = useT();
  const errs = validatePrize(value);
  const setType = (type: PrizeType) => {
    if (type === 'cash') onChange({ type, cashAmount: value.cashAmount ?? 1000, note: value.note });
    else if (type === 'gold') onChange({ type, goldQty: value.goldQty ?? 1, goldUnit: value.goldUnit ?? 'salung', note: value.note });
    else onChange({ type, itemName: value.itemName ?? '', itemNameEn: value.itemNameEn, note: value.note });
  };
  const gold = (q: number, u: GoldUnit) => onChange({ ...value, type: 'gold', goldQty: q, goldUnit: u });
  const isGold = (q: number, u: GoldUnit) => value.goldQty === q && value.goldUnit === u;

  return (
    <div className="stack" style={{ gap: compact ? 6 : 12 }}>
      <Segmented<PrizeType>
        value={value.type}
        onChange={setType}
        options={[
          { value: 'cash', label: t('prize.type.cash') },
          { value: 'gold', label: t('prize.type.gold') },
          { value: 'item', label: t('prize.type.item') },
        ]}
      />
      {value.type === 'cash' ? (
        <Field label={t('prize.cashAmount')}>
          <input
            type="number"
            min={1}
            step={1}
            value={value.cashAmount ?? ''}
            onChange={(e) => onChange({ ...value, cashAmount: e.target.value === '' ? undefined : Number(e.target.value) })}
          />
        </Field>
      ) : null}
      {value.type === 'gold' ? (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 6 }}>
            <Button size="small" variant={isGold(0.5, 'salung') ? 'primary' : 'default'} onClick={() => gold(0.5, 'salung')}>
              {t('prize.gold.half')}
            </Button>
            <Button size="small" variant={isGold(1, 'salung') ? 'primary' : 'default'} onClick={() => gold(1, 'salung')}>
              {t('prize.gold.1s')}
            </Button>
            <Button size="small" variant={isGold(2, 'salung') ? 'primary' : 'default'} onClick={() => gold(2, 'salung')}>
              {t('prize.gold.2s')}
            </Button>
            <Button size="small" variant={isGold(1, 'baht') ? 'primary' : 'default'} onClick={() => gold(1, 'baht')}>
              {t('prize.gold.1b')}
            </Button>
          </div>
          <div className="row">
            <Field label={t('prize.goldQty')}>
              <input
                type="number"
                min={0}
                step={0.5}
                style={{ width: 110 }}
                value={value.goldQty ?? ''}
                onChange={(e) => onChange({ ...value, goldQty: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </Field>
            <Field label={t('prize.goldUnit')}>
              <select value={value.goldUnit ?? 'salung'} onChange={(e) => onChange({ ...value, goldUnit: e.target.value as GoldUnit })}>
                <option value="salung">{t('prize.unit.salung')}</option>
                <option value="baht">{t('prize.unit.baht')}</option>
                <option value="gram">{t('prize.unit.gram')}</option>
              </select>
            </Field>
          </div>
        </div>
      ) : null}
      {value.type === 'item' ? (
        <div className="row">
          <Field label={t('prize.itemName')}>
            <input value={value.itemName ?? ''} onChange={(e) => onChange({ ...value, itemName: e.target.value })} />
          </Field>
          <Field label={`${t('prize.itemNameEn')} ${t('common.optional')}`}>
            <input value={value.itemNameEn ?? ''} onChange={(e) => onChange({ ...value, itemNameEn: e.target.value })} />
          </Field>
        </div>
      ) : null}
      {showNote ? (
        <Field label={`${t('prize.note')} ${t('common.optional')}`}>
          <input value={value.note ?? ''} placeholder={t('prize.notePlaceholder')} onChange={(e) => onChange({ ...value, note: e.target.value })} />
        </Field>
      ) : null}
      {errs.length ? <div className="danger" style={{ fontSize: 'var(--fs-xs)' }}>{errs.map((e) => t(`prize.err.${e}`)).join(' • ')}</div> : null}
    </div>
  );
}
