import React from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  Car,
  Droplets,
  Fuel,
  GitBranch,
  HeartHandshake,
  HeartPulse,
  Home,
  Landmark,
  PawPrint,
  PiggyBank,
  Pill,
  Receipt,
  Repeat,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Stethoscope,
  Ticket,
  Utensils,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';
import type { Transaction } from '../types/budget';

// Studio Luminous Pastel Spectrum
export const STUDIO_COLORS = {
  blue: '#7B9CFF',     // Periwinkle Blue (Audio Overview)
  mint: '#4CD98B',     // Mint Green (Video Overview)
  pink: '#F06292',     // Rose Pink (Slide Deck / Reports)
  violet: '#A970FF',   // Soft Violet (Mind Map)
  gold: '#F5D76E',     // Warm Butter Gold (Flashcards / Infographic)
  cyan: '#4DD0E1',     // Soft Aqua Cyan (Quiz)
  coral: '#FF7A7A',    // Soft Coral
  slate: '#9AA0A6',    // Calm Neutral
} as const;

export const STUDIO_GROUP_COLORS = [
  STUDIO_COLORS.mint,
  STUDIO_COLORS.violet,
  STUDIO_COLORS.blue,
  STUDIO_COLORS.cyan,
  STUDIO_COLORS.gold,
  STUDIO_COLORS.pink,
  STUDIO_COLORS.violet,
  STUDIO_COLORS.slate,
  STUDIO_COLORS.coral,
  STUDIO_COLORS.mint,
  STUDIO_COLORS.gold,
];

export interface CategoryVisual {
  icon: React.ReactNode;
  color: string;
}

export function getCategoryVisual(categoryName: string, groupName: string = ''): CategoryVisual {
  const cls = 'w-[17px] h-[17px] stroke-[1.75]';
  const cat = categoryName.toLowerCase();
  const grp = groupName.toLowerCase();

  // Income
  if (grp.includes('income') || cat.includes('payroll') || cat.includes('income')) {
    return { icon: <ArrowDownLeft className={cls} />, color: STUDIO_COLORS.mint };
  }

  // Giving
  if (grp.includes('giving') || cat.includes('church') || cat.includes('donation')) {
    return { icon: <HeartHandshake className={cls} />, color: STUDIO_COLORS.violet };
  }

  // Housing
  if (cat.includes('mortgage') || cat.includes('rent') || cat.includes('housing')) {
    return { icon: <Home className={cls} />, color: STUDIO_COLORS.blue };
  }
  if (cat.includes('internet')) {
    return { icon: <Wifi className={cls} />, color: STUDIO_COLORS.cyan };
  }
  if (cat.includes('electric')) {
    return { icon: <Zap className={cls} />, color: STUDIO_COLORS.gold };
  }
  if (cat.includes('utility') || cat.includes('water')) {
    return { icon: <Droplets className={cls} />, color: STUDIO_COLORS.cyan };
  }
  if (cat.includes('cellphone') || cat.includes('phone')) {
    return { icon: <Smartphone className={cls} />, color: STUDIO_COLORS.blue };
  }
  if (cat.includes('alarm')) {
    return { icon: <Shield className={cls} />, color: STUDIO_COLORS.violet };
  }
  if (cat.includes('pet')) {
    return { icon: <PawPrint className={cls} />, color: STUDIO_COLORS.gold };
  }

  // Transportation
  if (cat.includes('gas') || cat.includes('fuel')) {
    return { icon: <Fuel className={cls} />, color: STUDIO_COLORS.cyan };
  }
  if (cat.includes('maintenance')) {
    return { icon: <Wrench className={cls} />, color: STUDIO_COLORS.blue };
  }
  if (grp.includes('transport') || cat.includes('car') || cat.includes('auto')) {
    return { icon: <Car className={cls} />, color: STUDIO_COLORS.blue };
  }

  // Food
  if (cat.includes('grocer')) {
    return { icon: <ShoppingCart className={cls} />, color: STUDIO_COLORS.gold };
  }
  if (grp.includes('food') || cat.includes('restaurant') || cat.includes('dining') || cat.includes('coffee')) {
    return { icon: <Utensils className={cls} />, color: STUDIO_COLORS.gold };
  }

  // Personal
  if (cat.includes('clothing')) {
    return { icon: <Shirt className={cls} />, color: STUDIO_COLORS.pink };
  }
  if (cat.includes('subscription')) {
    return { icon: <Repeat className={cls} />, color: STUDIO_COLORS.violet };
  }
  if (cat.includes('hair') || cat.includes('cosmetic')) {
    return { icon: <Sparkles className={cls} />, color: STUDIO_COLORS.pink };
  }
  if (grp.includes('personal') || cat.includes('fun')) {
    return { icon: <ShoppingBag className={cls} />, color: STUDIO_COLORS.pink };
  }

  // Lifestyle
  if (grp.includes('lifestyle') || cat.includes('entertainment')) {
    return { icon: <Ticket className={cls} />, color: STUDIO_COLORS.pink };
  }

  // Health
  if (cat.includes('medicine') || cat.includes('vitamin')) {
    return { icon: <Pill className={cls} />, color: STUDIO_COLORS.coral };
  }
  if (cat.includes('doctor')) {
    return { icon: <Stethoscope className={cls} />, color: STUDIO_COLORS.coral };
  }
  if (grp.includes('health')) {
    return { icon: <HeartPulse className={cls} />, color: STUDIO_COLORS.coral };
  }

  // Savings & Debt
  if (grp.includes('saving') || cat.includes('emergency')) {
    return { icon: <PiggyBank className={cls} />, color: STUDIO_COLORS.mint };
  }
  if (grp.includes('debt') || cat.includes('loan') || cat.includes('heloc')) {
    return { icon: <Landmark className={cls} />, color: STUDIO_COLORS.gold };
  }

  return { icon: <Receipt className={cls} />, color: STUDIO_COLORS.slate };
}

export function getTransactionVisual(
  tx: Transaction,
  categoryName: string,
  groupName: string
): CategoryVisual {
  const cls = 'w-[17px] h-[17px] stroke-[1.75]';
  if (tx.transferAccountId) {
    return { icon: <ArrowLeftRight className={cls} />, color: STUDIO_COLORS.cyan };
  }
  if (tx.splits && tx.splits.length > 0) {
    return { icon: <GitBranch className={cls} />, color: STUDIO_COLORS.blue };
  }
  if (tx.amount > 0 && tx.categoryId === null) {
    return { icon: <ArrowDownLeft className={cls} />, color: STUDIO_COLORS.mint };
  }
  return getCategoryVisual(categoryName, groupName);
}
