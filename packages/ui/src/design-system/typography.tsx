/**
 * Typography System — Premium Text Components
 * 
 * Type-safe, semantic text components with consistent styling
 */

import React from 'react';
import { Text, TextStyle } from 'react-native';
import { typography, colors } from './tokens';

interface TextProps {
  children: React.ReactNode;
  style?: TextStyle;
  color?: string;
  numberOfLines?: number;
  onPress?: () => void;
}

// Display Heading — Large hero text
export function DisplayText({ children, style, color = colors.text, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontDisplay,
        fontSize: typography.fontSize['4xl'],
        fontWeight: typography.fontWeight.bold,
        lineHeight: typography.fontSize['4xl'] * typography.lineHeight.tight,
        color,
        letterSpacing: typography.letterSpacing.tight,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// H1 — Primary page heading
export function H1({ children, style, color = colors.text, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize['3xl'],
        fontWeight: typography.fontWeight.bold,
        lineHeight: typography.fontSize['3xl'] * typography.lineHeight.tight,
        color,
        letterSpacing: typography.letterSpacing.tight,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// H2 — Section heading
export function H2({ children, style, color = colors.text, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize['2xl'],
        fontWeight: typography.fontWeight.semibold,
        lineHeight: typography.fontSize['2xl'] * typography.lineHeight.snug,
        color,
        letterSpacing: typography.letterSpacing.tight,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// H3 — Subsection heading
export function H3({ children, style, color = colors.text, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize.xl,
        fontWeight: typography.fontWeight.semibold,
        lineHeight: typography.fontSize.xl * typography.lineHeight.snug,
        color,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// H4 — Card/module heading
export function H4({ children, style, color = colors.text, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize.lg,
        fontWeight: typography.fontWeight.medium,
        lineHeight: typography.fontSize.lg * typography.lineHeight.normal,
        color,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// Body — Regular paragraph text
export function Body({ children, style, color = colors.text, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize.base,
        fontWeight: typography.fontWeight.normal,
        lineHeight: typography.fontSize.base * typography.lineHeight.relaxed,
        color,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// BodyMedium — Emphasized body text
export function BodyMedium({ children, style, color = colors.text, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize.base,
        fontWeight: typography.fontWeight.medium,
        lineHeight: typography.fontSize.base * typography.lineHeight.relaxed,
        color,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// Small — Supporting text
export function Small({ children, style, color = colors.textMuted, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize.sm,
        fontWeight: typography.fontWeight.normal,
        lineHeight: typography.fontSize.sm * typography.lineHeight.normal,
        color,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// Caption — Metadata, timestamps
export function Caption({ children, style, color = colors.textFaint, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize.xs,
        fontWeight: typography.fontWeight.normal,
        lineHeight: typography.fontSize.xs * typography.lineHeight.normal,
        color,
        letterSpacing: typography.letterSpacing.wide,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// Code — Inline code
export function Code({ children, style, color = colors.text, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontMono,
        fontSize: typography.fontSize.sm,
        fontWeight: typography.fontWeight.normal,
        color,
        backgroundColor: colors.slate100,
        paddingHorizontal: 4,
        paddingVertical: 2,
        borderRadius: 4,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// Label — Form labels, metric labels
export function Label({ children, style, color = colors.textMuted, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize.sm,
        fontWeight: typography.fontWeight.medium,
        lineHeight: typography.fontSize.sm * typography.lineHeight.normal,
        color,
        letterSpacing: typography.letterSpacing.wide,
        textTransform: 'uppercase',
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// MetricValue — Large numeric display
export function MetricValue({ children, style, color = colors.text, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontDisplay,
        fontSize: typography.fontSize['3xl'],
        fontWeight: typography.fontWeight.bold,
        lineHeight: typography.fontSize['3xl'] * typography.lineHeight.tight,
        color,
        letterSpacing: typography.letterSpacing.tighter,
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}

// Link — Interactive text link
export function Link({ children, style, color = colors.link, onPress, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize.base,
        fontWeight: typography.fontWeight.medium,
        color,
        textDecorationLine: 'underline',
        ...style,
      }}
      onPress={onPress}
      {...props}
    >
      {children}
    </Text>
  );
}

// Badge Text — Small label text for badges
export function BadgeText({ children, style, color = colors.textInverse, ...props }: TextProps) {
  return (
    <Text
      style={{
        fontFamily: typography.fontSans,
        fontSize: typography.fontSize.xs,
        fontWeight: typography.fontWeight.semibold,
        color,
        letterSpacing: typography.letterSpacing.wide,
        textTransform: 'uppercase',
        ...style,
      }}
      {...props}
    >
      {children}
    </Text>
  );
}
