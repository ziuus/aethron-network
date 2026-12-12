/**
 * Premium Button Component
 * 
 * Variants: primary, secondary, outline, ghost, danger
 * Sizes: sm, md, lg
 */

import React from 'react';
import { TouchableOpacity, View, ActivityIndicator, ViewStyle, TextStyle } from 'react-native';
import { colors, spacing, radius, typography, shadows } from './tokens';
import { BodyMedium } from './typography';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps {
  children: React.ReactNode;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  style?: ViewStyle;
}

export function Button({
  children,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  fullWidth = false,
  icon,
  iconRight,
  style,
}: ButtonProps) {
  const isDisabled = disabled || loading;

  // Size configurations
  const sizeConfig = {
    sm: {
      height: 32,
      paddingHorizontal: spacing.md,
      fontSize: typography.fontSize.sm,
      iconSize: 14,
    },
    md: {
      height: 40,
      paddingHorizontal: spacing.lg,
      fontSize: typography.fontSize.base,
      iconSize: 16,
    },
    lg: {
      height: 48,
      paddingHorizontal: spacing.xl,
      fontSize: typography.fontSize.lg,
      iconSize: 20,
    },
  };

  const config = sizeConfig[size];

  // Variant styles
  const getVariantStyles = (): { container: ViewStyle; text: TextStyle } => {
    switch (variant) {
      case 'primary':
        return {
          container: {
            backgroundColor: isDisabled ? colors.slate300 : colors.orange500,
            borderWidth: 0,
            boxShadow: shadows.sm,
          },
          text: { color: colors.textInverse },
        };
      
      case 'secondary':
        return {
          container: {
            backgroundColor: isDisabled ? colors.slate200 : colors.slate100,
            borderWidth: 1,
            borderColor: isDisabled ? colors.slate300 : colors.border,
          },
          text: { color: isDisabled ? colors.textFaint : colors.text },
        };
      
      case 'outline':
        return {
          container: {
            backgroundColor: 'transparent',
            borderWidth: 1.5,
            borderColor: isDisabled ? colors.slate300 : colors.orange500,
          },
          text: { color: isDisabled ? colors.textFaint : colors.orange600 },
        };
      
      case 'ghost':
        return {
          container: {
            backgroundColor: 'transparent',
            borderWidth: 0,
          },
          text: { color: isDisabled ? colors.textFaint : colors.orange600 },
        };
      
      case 'danger':
        return {
          container: {
            backgroundColor: isDisabled ? colors.slate300 : colors.error,
            borderWidth: 0,
            boxShadow: shadows.sm,
          },
          text: { color: colors.textInverse },
        };
    }
  };

  const variantStyles = getVariantStyles();

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.7}
      style={[
        {
          height: config.height,
          paddingHorizontal: config.paddingHorizontal,
          borderRadius: radius.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.xs,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
          opacity: isDisabled ? 0.5 : 1,
          ...variantStyles.container,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={variantStyles.text.color} />
      ) : (
        <>
          {icon && <View style={{ width: config.iconSize, height: config.iconSize }}>{icon}</View>}
          <BodyMedium
            style={{
              fontSize: config.fontSize,
              fontWeight: typography.fontWeight.semibold,
              ...variantStyles.text,
            }}
          >
            {children}
          </BodyMedium>
          {iconRight && <View style={{ width: config.iconSize, height: config.iconSize }}>{iconRight}</View>}
        </>
      )}
    </TouchableOpacity>
  );
}
