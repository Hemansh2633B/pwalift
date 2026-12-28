import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router-dom'

type Variant = 'primary' | 'secondary' | 'ghost' | 'subtle' | 'danger-quiet'
type Size = 'sm' | 'md' | 'lg'

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    'bg-accent text-cream-soft border border-accent-deep hover:bg-accent-deep active:bg-accent-deep/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]',
  secondary:
    'bg-transparent text-ink border border-line-strong hover:border-ink-faint hover:bg-cream-deep/60',
  ghost: 'bg-transparent text-ink-soft border border-transparent hover:bg-cream-deep hover:text-ink',
  subtle: 'bg-cream-deep text-ink border border-line hover:border-line-strong',
  'danger-quiet': 'bg-transparent text-accent border border-accent/40 hover:bg-accent-soft',
}

const SIZE_CLASSES: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-[15px] gap-2',
}

const BASE =
  'inline-flex items-center justify-center rounded-md font-medium tracking-[0.01em] transition-all duration-150 select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50'

function classesFor(variant: Variant, size: Size, className?: string): string {
  return [BASE, VARIANT_CLASSES[variant], SIZE_CLASSES[size], className].filter(Boolean).join(' ')
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  children: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', className, type = 'button', children, ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={classesFor(variant, size, className)} {...rest}>
      {children}
    </button>
  )
})

export interface ButtonLinkProps extends Omit<LinkProps, 'className' | 'children'> {
  variant?: Variant
  size?: Size
  className?: string
  children: ReactNode
}

/** Router link styled as a button — used for CTAs that navigate. */
export function ButtonLink({ variant = 'primary', size = 'md', className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link className={classesFor(variant, size, className)} {...rest}>
      {children}
    </Link>
  )
}
