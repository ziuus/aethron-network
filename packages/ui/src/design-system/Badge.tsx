/**
 * Premium Badge Component
 * 
 * Small status indicators and labels
 */

import React from 'react';
import { View, ViewStyle } from 'react-native';
import { colors, spacing, radius } from './tokens';
import { BadgeText } from './typography';

export type BadgeVariant = 'default' | 'success' | 'warning' | 'error' | 'info' | 'orange';
export type BadgeSize = 'sm' | 'md' | 'lg';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  style?: ViewStyle;
}

export function Badge({
  children,
  variant = 'default',
  size = 'md',
  dot = false,
  style,
}: BadgeProps) {
  const sizeConfig = {
    sm: {
      paddingHorizontal: spacing.xs,
      paddingVertical: 2,
      fontSize: 10,
      dotSize: 6,
    },
    md: {
      paddingHorizontal: spacing.sm,
      paddingVertical: 3,
      fontSize: 11,
      dotSize: 7,
    },
    lg: {
      paddingHorizontal: spacing.md,
      paddingVertical: 4,
      fontSize: 12,
      dotSize: 8,
    },
  };

  const config = sizeConfig[size];

  const variantStyles: Record<BadgeVariant, { bg: string; text: string; border?: string }> = {
    default: {
      bg: colors.slate100,
      text: colors.textMuted,
      border: colors.slate200,
    },
    success: {
      bg: colors.successBg,
      text: colors.successDim,
      border: '#6EE7B7',
    },
    warning: {
      bg: colors.warningBg,
      text: colors.warningDim,
      border: '#FCD34D',
    },
    error: {
      bg: colors.errorBg,
      text: colors.errorDim,
      border: '#FCA5A5',
    },
    info: {
      bg: colors.slate100,
      text: colors.infoDim,
      border: '#93C5FD',
    },
    orange: {
      bg: colors.orange100,
      text: colors.orange700,
      border: colors.orange300,
    },
  };

  const colorScheme = variantStyles[variant];

  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: dot ? spacing.xs : 0,
          paddingHorizontal: config.paddingHorizontal,
          paddingVertical: config.paddingVertical,
          backgroundColor: colorScheme.bg,
          borderRadius: radius.sm,
          borderWidth: 0,
          borderColor: colorScheme.border || colorScheme.bg,
          alignSelf: 'flex-start',
        },
        style,
      ]}
    >
      {dot && (
        <View
          style={{
            width: config.dotSize,
            height: config.dotSize,
            borderRadius: config.dotSize / 2,
            backgroundColor: colorScheme.text,
          }}
        />
      )}
      <BadgeText style={{ fontSize: config.fontSize, color: colorScheme.text }}>
        {children}
      </BadgeText>
    </View>
  );
}

// Status-specific badge
export function StatusBadge({
  status,
  size = 'md',
}: {
  status: string;
  size?: BadgeSize;
}) {
  const getVariant = (status: string): BadgeVariant => {
    if (['verified', 'fulfilled', 'resolved', 'arrived'].includes(status)) return 'success';
    if (['rejected', 'failed', 'missed', 'critical'].includes(status)) return 'error';
    if (['reserved', 'authorized', 'dispatched', 'partially_executed', 'delayed'].includes(status)) return 'warning';
    if (['proposed', 'validated', 'in_transit', 'open'].includes(status)) return 'info';
    return 'default';
  };

  const formatLabel = (status: string): string => {
    return status.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  return (
    <Badge variant={getVariant(status)} size={size} dot>
      {formatLabel(status)}
    </Badge>
  );
}
