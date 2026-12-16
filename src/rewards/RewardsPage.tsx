import { useEffect, useRef, useState } from 'react'
import { SiteHeader } from '../components/SiteHeader'
import { SiteFooter, StampCard } from '../components/Sections'
import { loyalty } from '../data/sections'
import { assets } from '../data/scene'

/**
 * Sindibad Rewards: join, or sign in with your phone (6-digit text code) to see your card and history.
 * PREVIEW: no real accounts yet. Any 6-digit code works and the card shows sample stamps,
 * until it's connected to the restaurant's system (Prefss) and an SMS service.
 */
type Step = 'start' | 'code' | 'card'
type Mode = 'join' | 'member'

const SAMPLE_HISTORY = [
  { date: 'Dec 11', what: 'Mix Platter', kind: 'stamp' },
  { date: 'Dec 4', what: 'Half Chicken Platter', kind: 'stamp' },
  { date: 'Nov 27', what: 'Chicken Shish Tawook', kind: 'stamp' },
  { date: 'Nov 20', what: 'Discount on your 6th plate', kind: 'reward' },
  { date: 'Nov 13', what: 'Beef Kebab Platter', kind: 'stamp' },
] as const

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 10)
const prettyPhone = (d: string) => (d.length > 6 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d.length > 3 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : d)

export default function RewardsPage() {
  const [step, setStep] = useState<Step>('start')
  const [mode, setMode] = useState<Mode>('join')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [birthday, setBirthday] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const codeRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (step === 'code') codeRef.current?.focus() }, [step])
  useEffect(() => { window.scrollTo(0, 0) }, [step])

  const phoneOk = digits(phone).length === 10
  const sendCode = (e: React.FormEvent) => {
    e.preventDefault()
    if (!phoneOk || (mode === 'join' && !name.trim())) return
    setBusy(true)
    window.setTimeout(() => { setBusy(false); setCode(''); setStep('code') }, 600) // PREVIEW: no SMS is sent
  }
  const verify = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (code.length !== 6) return
    setBusy(true)
    window.setTimeout(() => { setBusy(false); setStep('card') }, 500) // PREVIEW: any code is accepted
  }
  useEffect(() => { if (code.length === 6 && step === 'code') verify() }, [code]) // eslint-disable-line react-hooks/exhaustive-deps

  const first = name.trim().split(/\s+/)[0] || 'there'
  const filled = mode === 'join' ? 0 : 3
  const left = loyalty.stamps - 1 - filled

  return (
    <div className="rw">
      <SiteHeader logoHref="./" />

      <main className="rw-main">
        {step === 'start' && (
          <section className="rw-start">
            <div className="rw-intro">
              <p className="rw-kicker"><span className="pill">Sindibad Rewards</span></p>
              <h1>Five plates in, <span>the sixth is on discount.</span></h1>
              <p className="rw-lead">A stamp with every plate, a treat on your birthday. Free to join, nothing to carry: your phone number is your card.</p>
              <div className="rw-card-peek" aria-hidden="true"><StampCard filled={3} /></div>
            </div>

            <div className="rw-panel">
              <div className="rw-tabs" role="tablist" aria-label="Rewards">
                <button type="button" role="tab" aria-selected={mode === 'join'} className={mode === 'join' ? 'is-on' : ''} onClick={() => setMode('join')}>Join</button>
                <button type="button" role="tab" aria-selected={mode === 'member'} className={mode === 'member' ? 'is-on' : ''} onClick={() => setMode('member')}>I’m a member</button>
              </div>
              <form className="rw-form" onSubmit={sendCode}>
                <h2>{mode === 'join' ? 'Join in a minute' : 'Check your card'}</h2>
                {mode === 'join' && (
                  <label className="rw-field">
                    <span>First name</span>
                    <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={40} required />
                  </label>
                )}
                <label className="rw-field">
                  <span>Phone number</span>
                  <input value={prettyPhone(digits(phone))} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel-national" placeholder="(613) 555-0123" required />
                </label>
                {mode === 'join' && (
                  <label className="rw-field">
                    <span>Birthday <small>(optional, for your birthday treat)</small></span>
                    <input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
                  </label>
                )}
                <button type="submit" className="order-button rw-submit" disabled={busy || !phoneOk || (mode === 'join' && !name.trim())}>
                  {busy ? 'Sending…' : 'Text me a code'}
                </button>
                <p className="rw-fine">We’ll text you a 6-digit code to confirm it’s you. {mode === 'join' ? 'By joining you agree to get your stamps and offers by text. Reply STOP anytime.' : ''}</p>
              </form>
            </div>
          </section>
        )}

        {step === 'code' && (
          <section className="rw-narrow">
            <button type="button" className="rw-back" onClick={() => setStep('start')}>‹ Back</button>
            <h1 className="rw-title">Enter your code</h1>
            <p className="rw-lead">We texted a 6-digit code to <strong>{prettyPhone(digits(phone))}</strong>.</p>
            <form onSubmit={verify}>
              <label className="rw-code" onClick={() => codeRef.current?.focus()}>
                <input ref={codeRef} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric" autoComplete="one-time-code" aria-label="6-digit code" />
                {Array.from({ length: 6 }, (_, i) => (
                  <span key={i} className={`${code[i] ? 'is-filled' : ''} ${i === code.length ? 'is-next' : ''}`} aria-hidden="true">{code[i] ?? ''}</span>
                ))}
              </label>
              <button type="submit" className="order-button rw-submit" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
            </form>
            <button type="button" className="rw-link" onClick={() => setCode('')}>Didn’t get it? Send again</button>
            <p className="rw-preview">Preview: no text is sent yet, any 6 digits work.</p>
          </section>
        )}

        {step === 'card' && (
          <section className="rw-member">
            <div className="rw-member__head">
              <p className="rw-kicker"><span className="pill">{mode === 'join' ? 'Welcome to the club' : 'Your rewards'}</span></p>
              <h1 className="rw-title">Hi {mode === 'join' ? first : 'Sara'}</h1>
              <p className="rw-lead">
                {left > 0 ? <>Your card is ready. <strong>{left} more plate{left > 1 ? 's' : ''}</strong> and your next one comes with a discount.</> : <>Your discount is ready. Show this screen when you order.</>}
              </p>
            </div>

            <div className="rw-member__grid">
              <div className="rw-member__card">
                <StampCard filled={filled} name={prettyPhone(digits(phone))} />
                <p className="rw-how">Show your phone number when you pay, in the restaurant or online, and we add a stamp for every plate.</p>
              </div>

              <div className="rw-side">
                <div className="rw-perk">
                  <img src={assets.logoFlame} alt="" width={100} height={71} />
                  <div>
                    <strong>Birthday treat</strong>
                    <span>{birthday || mode === 'member' ? 'Waiting for you in your birthday week.' : 'Add your birthday to get it.'}</span>
                  </div>
                </div>

                <h2 className="rw-h2">History</h2>
                {mode === 'join' ? (
                  <p className="rw-empty">Nothing yet. Your first stamp comes with your first plate.</p>
                ) : (
                  <ul className="rw-history">
                    {SAMPLE_HISTORY.map((h, i) => (
                      <li key={i}>
                        <span className={`rw-history__icon ${h.kind === 'reward' ? 'is-reward' : ''}`} aria-hidden="true">{h.kind === 'reward' ? '%' : '+1'}</span>
                        <div><strong>{h.what}</strong><small>{h.date}</small></div>
                        <em>{h.kind === 'reward' ? 'Discount used' : 'Stamp'}</em>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="rw-actions">
                  <a className="order-button rw-submit" href="./order">Order now</a>
                  <button type="button" className="rw-link" onClick={() => { setStep('start'); setCode(''); setPhone('') }}>Sign out</button>
                </div>
              </div>
            </div>
            <p className="rw-preview">Preview with sample data. Real stamps appear once Rewards is connected to the restaurant’s system.</p>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  )
}
