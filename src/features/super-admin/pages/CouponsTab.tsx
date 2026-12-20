/* eslint-disable @typescript-eslint/no-explicit-any */
import * as React from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { errMsg } from '@/lib/api'
import { sa } from '../api'
import { useFetch, usePerms } from '../hooks'
import { dateOnly, inr, isoDay } from '../format'
import { DataTable, Field, Modal, Notice, Panel, Pill, SelectInput, Spinner, TextInput, useAction, type Column } from '../ui/kit'
import { usePlans } from '../shared'

const describeDiscount = (c: any) => (c.discountType === 'PERCENT' ? `${Number(c.discountValue)}% off` : `${inr(c.discountValue, { decimals: 2 })} off`)
const describeDuration = (c: any) => (c.duration === 'FOREVER' ? 'every payment' : c.duration === 'REPEATING' ? `first ${c.durationCycles} payments` : 'first payment only')

/** Coupons and discounts. Everything here is data: create, restrict or switch off a coupon without a code change. */
export function CouponsTab() {
  const { can } = usePerms()
  const list = useFetch(() => sa.coupons(), [])
  const [editing, setEditing] = React.useState<any | 'new' | null>(null)
  const { busy, run } = useAction()

  const columns: Column<any>[] = [
    { key: 'code', header: 'Code', primary: true, cell: (c) => <span className="font-mono text-[13px] font-semibold text-zinc-900 dark:text-zinc-50">{c.code}</span> },
    { key: 'what', header: 'Discount', cell: (c) => <span>{describeDiscount(c)} <span className="text-zinc-500">· {describeDuration(c)}</span></span> },
    { key: 'where', header: 'Applies to', hideOnMobile: true, cell: (c) => (
      <span className="text-[12.5px] text-zinc-600 dark:text-zinc-400">
        {c.organizationId ? 'One restaurant only' : c.applicablePlanCodes?.length ? c.applicablePlanCodes.join(', ') : 'All plans'}
        {c.applicableIntervals?.length ? ` · ${c.applicableIntervals.map((i: string) => i.toLowerCase()).join('/')}` : ''}
      </span>
    ) },
    { key: 'used', header: 'Used', cell: (c) => <span className="tabular-nums">{c.redemptionCount}{c.maxRedemptions ? ` / ${c.maxRedemptions}` : ''}{c.pendingCheckouts ? <span className="text-zinc-500"> (+{c.pendingCheckouts} in progress)</span> : null}</span> },
    { key: 'valid', header: 'Valid', hideOnMobile: true, cell: (c) => <span className="text-[12.5px] text-zinc-600 dark:text-zinc-400">{c.validFrom ? dateOnly(c.validFrom) : 'now'} → {c.validUntil ? dateOnly(c.validUntil) : 'no end'}</span> },
    { key: 'status', header: 'Status', cell: (c) => {
      const expired = c.validUntil && new Date(c.validUntil) < new Date()
      return !c.isActive ? <Pill tone="neutral">Off</Pill> : expired ? <Pill tone="warn">Expired</Pill> : <Pill tone="good">Live</Pill>
    } },
    ...(can('plans.manage') ? [{ key: 'act', header: '', align: 'right' as const, cell: (c: any) => (
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="outline" onClick={() => setEditing(c)}>Edit</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => { await sa.updateCoupon(c.id, { isActive: !c.isActive }); list.reload() }, c.isActive ? `${c.code} switched off` : `${c.code} switched on`)}>{c.isActive ? 'Switch off' : 'Switch on'}</Button>
      </div>
    ) }] : []),
  ]

  return (
    <div className="space-y-4">
      <Panel
        title="Coupons & discounts"
        description="A coupon takes a percentage or a fixed amount off the plan price before GST, for the first payment, the first few payments, or for as long as the restaurant stays. Restaurants enter the code at checkout. Create as many as you like: nothing needs a deploy."
        actions={can('plans.manage') ? <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New coupon</Button> : undefined}
        flush
      >
        <div className="mt-3">
          <DataTable columns={columns} rows={list.data ?? undefined} loading={list.loading} error={list.error} onRetry={list.reload} rowKey={(c) => c.id} emptyTitle="No coupons yet" emptyHint="Create one for a launch offer, a partner deal or a private discount for a single restaurant." />
        </div>
      </Panel>
      <Notice tone="info" title="How discounts reach the bill">
        The discounted price is what Razorpay charges, GST is calculated on the discounted amount, and each tax invoice shows the list price, the discount and the coupon code. A used coupon&apos;s discount cannot be edited: switch it off and create a new one.
      </Notice>
      {editing && <CouponEditor coupon={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload() }} />}
    </div>
  )
}

function CouponEditor({ coupon, onClose, onSaved }: { coupon: any | null; onClose: () => void; onSaved: () => void }) {
  const { busy, run } = useAction()
  const plans = usePlans()
  const used = Number(coupon?.redemptionCount ?? 0) > 0
  // the coupon's day as the team reads it (local time), not the UTC day
  const toLocal = (v?: string | null) => (v ? isoDay(new Date(v)) : '')
  const [f, setF] = React.useState({
    code: coupon?.code ?? '', description: coupon?.description ?? '', discountType: coupon?.discountType ?? 'PERCENT', discountValue: String(coupon?.discountValue ?? ''),
    duration: coupon?.duration ?? 'ONCE', durationCycles: String(coupon?.durationCycles ?? 3), validFrom: toLocal(coupon?.validFrom), validUntil: toLocal(coupon?.validUntil),
    maxRedemptions: coupon?.maxRedemptions ? String(coupon.maxRedemptions) : '', perOrgLimit: String(coupon?.perOrgLimit ?? 1),
    plans: (coupon?.applicablePlanCodes as string[]) ?? [], intervals: (coupon?.applicableIntervals as string[]) ?? [], organizationId: coupon?.organizationId ?? '',
  })
  const [err, setErr] = React.useState<string | null>(null)
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }))
  const toggle = (k: 'plans' | 'intervals', v: string) => set(k, f[k].includes(v) ? f[k].filter((x: string) => x !== v) : [...f[k], v])
  // only commercial plans a restaurant can actually buy are offered as a restriction
  const buyable = (plans.data?.plans ?? []).filter((p: any) => p.isActive && p.isPublic)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    const body: any = {
      description: f.description.trim() || undefined, discountType: f.discountType, discountValue: Number(f.discountValue), duration: f.duration,
      ...(f.duration === 'REPEATING' ? { durationCycles: Number(f.durationCycles) } : {}),
      validFrom: f.validFrom ? new Date(`${f.validFrom}T00:00:00`).toISOString() : coupon ? null : undefined, // local midnight, not 05:30 IST
      validUntil: f.validUntil ? new Date(`${f.validUntil}T23:59:59`).toISOString() : coupon ? null : undefined,
      maxRedemptions: f.maxRedemptions ? Number(f.maxRedemptions) : coupon ? null : undefined, perOrgLimit: Number(f.perOrgLimit) || 1,
      applicablePlanCodes: f.plans, applicableIntervals: f.intervals,
    }
    if (!coupon) { body.code = f.code.trim(); if (f.organizationId.trim()) body.organizationId = f.organizationId.trim() }
    if (coupon && used) { delete body.discountType; delete body.discountValue; delete body.duration; delete body.durationCycles }
    try {
      const ok = await run(() => (coupon ? sa.updateCoupon(coupon.id, body) : sa.createCoupon(body)), coupon ? 'Coupon updated' : 'Coupon created')
      if (ok) onSaved()
    } catch (x) { setErr(errMsg(x)) }
  }
  const invalid = (!coupon && !/^[A-Za-z0-9_-]{3,40}$/.test(f.code.trim())) || !(Number(f.discountValue) > 0) || (f.discountType === 'PERCENT' && Number(f.discountValue) > 100) || (f.duration === 'REPEATING' && !(Number(f.durationCycles) > 0))

  return (
    <Modal open onClose={onClose} title={coupon ? `Edit ${coupon.code}` : 'New coupon'} size="lg"
      description={used ? 'This coupon has been used, so its discount is locked. You can still change who can use it, how long it lasts and switch it off.' : 'Restaurants type the code at checkout.'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="sa-coupon" disabled={busy || invalid}>{busy && <Spinner />} {coupon ? 'Save changes' : 'Create coupon'}</Button></>}>
      <form id="sa-coupon" onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Code" hint={coupon ? 'Cannot be changed' : '3-40 letters, digits, - or _. Not case-sensitive.'}><TextInput value={f.code} disabled={!!coupon} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="LAUNCH25" className="font-mono uppercase" /></Field>
          <Field label="Note for your team" hint="Not shown to restaurants"><TextInput value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={500} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Discount type"><SelectInput disabled={used} value={f.discountType} onChange={(v) => set('discountType', v)} options={[{ value: 'PERCENT', label: 'Percentage off' }, { value: 'FLAT', label: 'Fixed amount off (₹)' }]} /></Field>
          <Field label={f.discountType === 'PERCENT' ? 'Percent' : 'Rupees (before GST)'}><TextInput type="number" min={0.01} max={f.discountType === 'PERCENT' ? 100 : undefined} step="0.01" disabled={used} value={f.discountValue} onChange={(e) => set('discountValue', e.target.value)} /></Field>
          <Field label="Lasts for"><SelectInput disabled={used} value={f.duration} onChange={(v) => set('duration', v)} options={[{ value: 'ONCE', label: 'First payment only' }, { value: 'REPEATING', label: 'A number of payments' }, { value: 'FOREVER', label: 'Every payment' }]} /></Field>
        </div>
        {f.duration === 'REPEATING' && <Field label="Number of discounted payments" hint="Monthly plans: months. Yearly plans: years."><TextInput type="number" min={1} max={120} disabled={used} value={f.durationCycles} onChange={(e) => set('durationCycles', e.target.value)} className="max-w-[160px]" /></Field>}
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Valid from"><TextInput type="date" value={f.validFrom} onChange={(e) => set('validFrom', e.target.value)} /></Field>
          <Field label="Valid until" hint="Last day"><TextInput type="date" value={f.validUntil} onChange={(e) => set('validUntil', e.target.value)} /></Field>
          <Field label="Total uses" hint="Blank = unlimited"><TextInput type="number" min={1} value={f.maxRedemptions} onChange={(e) => set('maxRedemptions', e.target.value)} /></Field>
          <Field label="Uses per restaurant"><TextInput type="number" min={1} value={f.perOrgLimit} onChange={(e) => set('perOrgLimit', e.target.value)} /></Field>
        </div>
        <div>
          <p className="mb-1.5 text-[12.5px] font-medium text-zinc-700 dark:text-zinc-300">Only for these plans <span className="font-normal text-zinc-500">(none ticked = every plan)</span></p>
          <div className="grid gap-2 sm:grid-cols-2">
            {buyable.map((p: any) => (
              <label key={p.code} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-zinc-200 px-3 py-2 text-[13.5px] dark:border-white/10">
                <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={f.plans.includes(p.code)} onChange={() => toggle('plans', p.code)} />
                {p.name} <span className="ml-auto text-[11.5px] text-zinc-500">{String(p.billingInterval).toLowerCase()}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-[13.5px]">
          <span className="text-[12.5px] font-medium text-zinc-700 dark:text-zinc-300">Billing period:</span>
          {['MONTHLY', 'YEARLY'].map((i) => <label key={i} className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={f.intervals.includes(i)} onChange={() => toggle('intervals', i)} /> {i === 'MONTHLY' ? 'Monthly' : 'Yearly'}</label>)}
          <span className="text-[12px] text-zinc-500">(none ticked = both)</span>
        </div>
        {!coupon && <Field label="Private to one restaurant (optional)" hint="Paste the restaurant's organisation id to make this coupon usable by them alone"><TextInput value={f.organizationId} onChange={(e) => set('organizationId', e.target.value)} placeholder="Leave blank for a public coupon" className="font-mono text-[12.5px]" /></Field>}
        {err && <Notice tone="bad">{err}</Notice>}
      </form>
    </Modal>
  )
}
