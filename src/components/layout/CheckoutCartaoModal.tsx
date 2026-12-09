'use client'
import type { SellablePlan } from '@/lib/planCatalog'
import { CheckoutAssinatura } from './CheckoutAssinatura'

/** Checkout de assinatura (cartão ou Pix/boleto; só cartão para quem já tem assinatura). Ver CheckoutAssinatura. */
export function CheckoutCartaoModal({ onClose, plano }: { onClose: () => void; plano?: SellablePlan }) {
  return <CheckoutAssinatura onClose={onClose} plano={plano} />
}
