import { useLayoutEffect, useRef } from 'react'
import { gsap, ScrollTrigger, SplitText, REDUCED_MOTION } from '../lib/gsap'
import { initSmoothScroll } from '../lib/smooth-scroll'
import { assets, imageSize } from '../data/scene'
import { story } from '../data/story'
import { SiteHeader } from '../components/SiteHeader'
import { SiteFooter } from '../components/Sections'

/**
 * Our Story: a scroll-told journey. A route line runs down the page; each stop (country / restaurant)
 * lights up as you reach it, and at the end everything it gave him lands on one grill — Sindibad.
 */
/** Haidar's name stands out a little wherever it appears in the text. */
const withName = (text: string) =>
  text.split(/(Haidar)/).map((part, i) => (part === 'Haidar' ? <strong key={i} className="story-name">{part}</strong> : part))

export default function StoryPage() {
  const root = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const stopScroll = initSmoothScroll()
    const el = root.current!
    const mm = gsap.matchMedia()
    const ctx = gsap.context(() => {
      mm.add({ full: '(prefers-reduced-motion: no-preference)', reduce: REDUCED_MOTION }, (c) => {
        const stops = gsap.utils.toArray<HTMLElement>('[data-stop]')
        // without motion: everything simply visible and lit
        if (c.conditions?.reduce) {
          stops.forEach((s) => s.classList.add('is-lit'))
          gsap.set('[data-fill]', { scaleY: 1 })
          return
        }

        // opening title rises line by line
        SplitText.create('[data-story-title]', {
          type: 'lines', mask: 'lines', autoSplit: true,
          onSplit: (self) => gsap.from(self.lines, { yPercent: 110, duration: 1.2, stagger: 0.1, ease: 'power4.out', delay: 0.15 }),
        })
        gsap.from('[data-story-lead], [data-story-cue]', { autoAlpha: 0, y: 20, duration: 1, stagger: 0.15, delay: 0.6 })

        // the route fills with ember as you travel down it
        gsap.fromTo('[data-fill]', { scaleY: 0 }, {
          scaleY: 1, ease: 'none',
          scrollTrigger: { trigger: '[data-route]', start: 'top 60%', end: 'bottom 60%', scrub: true },
        })

        stops.forEach((s) => {
          // the stop ignites when the line reaches it
          ScrollTrigger.create({ trigger: s, start: 'top 60%', onEnter: () => s.classList.add('is-lit'), onLeaveBack: () => s.classList.remove('is-lit') })
          gsap.from(s.querySelectorAll('[data-in]'), {
            autoAlpha: 0, y: 40, duration: 1, stagger: 0.1, ease: 'power3.out',
            scrollTrigger: { trigger: s, start: 'top 75%' },
          })
          // the big place name drifts a little slower than the page
          gsap.fromTo(s.querySelector('[data-place]'), { yPercent: 8 }, {
            yPercent: -8, ease: 'none', scrollTrigger: { trigger: s, start: 'top bottom', end: 'bottom top', scrub: true },
          })
        })

        // finale: what every stop gave him lands, one by one, then the grill's name
        const fin = el.querySelector<HTMLElement>('[data-final]')!
        const tl = gsap.timeline({ scrollTrigger: { trigger: fin, start: 'top 65%' } })
        tl.from(fin.querySelectorAll('[data-gave]'), { autoAlpha: 0, y: 30, scale: 0.9, duration: 0.6, stagger: 0.12, ease: 'back.out(1.6)' })
          .from(fin.querySelector('[data-final-logo]'), { autoAlpha: 0, scale: 0.7, duration: 0.9, ease: 'back.out(1.8)' }, '-=0.1')
          .from(fin.querySelectorAll('[data-final-in]'), { autoAlpha: 0, y: 24, duration: 0.8, stagger: 0.12 }, '-=0.4')
      })
    }, el)
    return () => { mm.revert(); ctx.revert(); stopScroll() }
  }, [])

  return (
    <div ref={root} className="story">
      {/* a light smoke drifting behind the whole story, with a few embers */}
      <div className="story-bg" aria-hidden="true">
        <img src={assets.smoke} alt="" />
        <img src={assets.smoke} alt="" />
        <img src={assets.smoke} alt="" />
        <div className="story-bg__sparks">
          {[6, 14, 23, 31, 42, 55, 63, 71, 82, 91].map((x, i) => (
            <span key={x} style={{ left: `${x}%`, animationDelay: `${(i * 1.13) % 6}s`, animationDuration: `${6 + ((i * 1.7) % 4)}s` }} />
          ))}
        </div>
      </div>
      <SiteHeader logoHref="./" />

      <section className="story-hero">
        <div className="story-hero__glow" aria-hidden="true" />
        <img className="story-hero__smoke" src={assets.smoke} alt="" aria-hidden="true" />
        <p className="story-kicker"><span className="pill">{story.kicker}</span></p>
        <h1 className="story-hero__title" data-story-title>
          {story.title.split('. ').map((t, i, all) => <span key={i} className={i === 0 ? 'is-accent' : undefined}>{t}{i < all.length - 1 ? '.' : ''}</span>)}
        </h1>
        <p className="story-hero__lead" data-story-lead>{withName(story.lead)}</p>
        <span className="story-cue" data-story-cue aria-hidden="true"><span /></span>
      </section>

      <section className="story-route" data-route aria-label="Haidar’s journey">
        <div className="story-line" aria-hidden="true"><span data-fill /></div>
        <ol>
          {story.chapters.map((ch, i) => (
            <li key={ch.place} className="story-stop" data-stop>
              <span className="story-stop__dot" aria-hidden="true">
                <img src={assets.logoFlame} alt="" width={100} height={71} loading="lazy" />
              </span>
              <span className="story-stop__ghost" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <div className="story-stop__body">
                <p className="story-stop__chapter" data-in>Chapter {i + 1} · {ch.title}</p>
                <h2 className="story-stop__place" data-place>{ch.place}</h2>
                <p className="story-stop__text" data-in>{withName(ch.text)}</p>
                <p className="story-stop__gave" data-in><span>He brought</span> {ch.gave}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="story-final" data-final>
        <div className="story-final__glow" aria-hidden="true" />
        <ul className="story-final__gave" aria-label="What each chapter brought">
          {story.chapters.map((ch) => <li key={ch.place} data-gave>{ch.gave}</li>)}
        </ul>
        <span className="story-final__plus" aria-hidden="true">=</span>
        <img className="story-final__logo" data-final-logo src={assets.logo} alt="Sindibad BBQ & Grill" width={imageSize.logo[0]} height={imageSize.logo[1]} loading="lazy" />
        <h2 className="story-final__title" data-final-in>{story.final.title}</h2>
        <p className="story-final__text" data-final-in>{withName(story.final.text)}</p>
        <div data-final-in><a className="order-button" href={story.final.cta.href}>{story.final.cta.label}</a></div>
      </section>

      <SiteFooter />
    </div>
  )
}
