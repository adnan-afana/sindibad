import { useEffect, useId, useState } from 'react'
import { assets, hero, imageSize } from '../data/scene'

/** Logo, nav and Order button. Its only state is the mobile menu (changes on click, never on scroll). */
export function SiteHeader({ logoHref = '#top' }: { logoHref?: string }) {
  const [open, setOpen] = useState(false)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className="site-header" data-open={open || undefined}>
      <a className="site-header__logo" href={logoHref}>
        <img src={assets.logo} alt={hero.logoAlt} width={imageSize.logo[0]} height={imageSize.logo[1]} draggable={false} decoding="async" fetchPriority="high" />
        {/* hover fire, masked by the logo so it never leaves the letters */}
        <span className="logo-fire" aria-hidden="true" style={{ maskImage: `url("${assets.logo}")`, WebkitMaskImage: `url("${assets.logo}")` }}>
          <span />
        </span>
      </a>
      <nav className="site-nav" aria-label="Main">
        <ul id={listId} className="site-nav__list">
          {hero.nav.map((item) => (
            <li key={item.label}>
              <a href={item.href} onClick={() => setOpen(false)} className={item.href.startsWith('tel:') ? 'nav-phone' : undefined}>
                {item.href.startsWith('tel:') && <svg className="phone-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z" /></svg>}
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <a className="order-button" href={hero.order.href}>{hero.order.label}</a>
      <button
        type="button"
        className="menu-toggle"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={open ? 'Close menu' : 'Open menu'}
        onClick={() => setOpen((v) => !v)}
      >
        <span /><span /><span />
      </button>
    </header>
  )
}
