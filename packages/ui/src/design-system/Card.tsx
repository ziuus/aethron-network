/**
 * Premium Card Component
 * 
 * Elevated surface for content grouping
 */

import React from 'react';
import { View, ViewStyle, TouchableOpacity } from 'react-native';
import { colors, spacing, radius, shadows } from './tokens';

interface CardProps {
  children: React.ReactNode;
  variant?: 'default' | 'flat' | 'bordered' | 'elevated';
  padding?: keyof typeof spacing;
  onPress?: () => void;
  style?: import("react-native").StyleProp<ViewStyle>;
}

export function Card({
  children,
  variant = 'default',
  padding = 'lg',
  onPress,
  style,
}: CardProps) {
  const variantStyles: Record<string, ViewStyle> = {
    default: {
      backgroundColor: colors.panel,
      borderWidth: 1,
      borderColor: colors.border,
      boxShadow: shadows.sm,
    },
    flat: {
      backgroundColor: colors.panelAlt,
      borderWidth: 0,
    },
    bordered: {
      backgroundColor: colors.panel,
      borderWidth: 1,
      borderColor: colors.borderEmphasis,
    },
    elevated: {
      backgroundColor: colors.raised,
      borderWidth: 0,
      boxShadow: shadows.lg,
    },
  };

  const content = (
    <View
      style={[
        {
          borderRadius: radius.lg,
          padding: spacing[padding],
          ...variantStyles[variant],
        },
        style,
      ]}
    >
      {children}
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.8}>
        {content}
      </TouchableOpacity>
    );
  }

  return content;
}

// Specialized Card variants

export function MetricCard({
  children,
  highlight = false,
  style,
}: {
  children: React.ReactNode;
  highlight?: boolean;
  style?: import("react-native").StyleProp<ViewStyle>;
}) {
  return (
    <Card
      variant={highlight ? 'elevated' : 'default'}
      padding="lg"
      style={[
        {
          borderLeftWidth: 3,
          borderLeftColor: highlight ? colors.orange500 : colors.border,
        },
        style,
      ]}
    >
      {children}
    </Card>
  );
}

export function StatusCard({
  children,
  status,
  style,
}: {
  children: React.ReactNode;
  status: 'success' | 'warning' | 'error' | 'info';
  style?: import("react-native").StyleProp<ViewStyle>;
}) {
  const statusColors = {
    success: colors.success,
    warning: colors.warning,
    error: colors.error,
    info: colors.info,
  };

  const statusColor = statusColors[status];
  
  return (
    <Card
      variant="default"
      padding="md"
      style={[
        {
          borderLeftWidth: 4,
          borderLeftColor: statusColor,
          backgroundColor: `${statusColor}08`
        },
        style,
      ]}
    >
      {children}
    </Card>
  );
}
