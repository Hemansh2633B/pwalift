import { motion } from 'framer-motion'
import { ShieldCheck, Cpu, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ROUTES } from '@/config/appConfig'
import { ButtonLink } from '@/components/ui/Button'

export function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-line bg-cream">
      <div className="mx-auto grid max-w-shell items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:px-8 lg:pb-24 lg:pt-16">
        <div>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-paper px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
            ML photo-fundability · transparent fundraising
          </motion.p>

          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.05 }}
            className="mt-5 font-display text-display-xl text-ink"
          >
            Every photo can help a&nbsp;paw move forward.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.12 }}
            className="mt-5 max-w-xl text-lg leading-relaxed text-ink-muted"
          >
            Turn a photograph of your pet into an opportunity to support the animals who need it.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.18 }}
            className="mt-8 flex flex-wrap items-center gap-3"
          >
            <ButtonLink to={ROUTES.score} size="lg">
              Score a photo
              <ArrowRight className="h-4 w-4" aria-hidden />
            </ButtonLink>
            <ButtonLink to={ROUTES.ledger} size="lg" variant="secondary">
              See where support goes
            </ButtonLink>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.3 }}
            className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-ink-muted"
          >
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
              Your photo is processed on this device — never uploaded for inference.
            </span>
            <Link
              to={ROUTES.about}
              className="inline-flex items-center gap-1.5 underline decoration-line-strong underline-offset-2 hover:text-ink"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
              How it works
            </Link>
          </motion.div>
        </div>

        <motion.figure
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.55, delay: 0.1 }}
          className="relative"
        >
          <div className="overflow-hidden rounded-lg border border-line bg-paper shadow-card">
            <img
              src="/images/hero-dog.jpg"
              alt="Warm sunlit editorial portrait of a brown mixed-breed dog looking at the camera (generated for Pawlift's fictional demonstration animals)"
              width={1200}
              height={800}
              className="aspect-[3/2] w-full object-cover"
              fetchPriority="high"
            />
          </div>
          <figcaption className="mt-3 flex items-center justify-between text-xs text-ink-faint">
            <span>Portrait generated for Pawlift — fictional demonstration animal</span>
            <span>Phase 1 prototype</span>
          </figcaption>
          <div className="absolute -bottom-5 left-4 hidden rounded-md border border-line bg-paper px-3.5 py-2.5 shadow-card sm:block">
            <p className="font-display text-[13px] italic text-ink-soft">“Good light is the first act of care.”</p>
          </div>
        </motion.figure>
      </div>
    </section>
  )
}
