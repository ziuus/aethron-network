/**
 * Premium Input Component
 * 
 * Text input with consistent styling and states
 */

import React, { useState } from 'react';
import { View, TextInput, ViewStyle, TextStyle } from 'react-native';
import { colors, spacing, radius, typography, shadows } from './tokens';
import { Small, Label } from './typography';

interface InputProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  multiline?: boolean;
  numberOfLines?: number;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  style?: ViewStyle;
  inputStyle?: TextStyle;
}

export function Input({
  value,
  onChangeText,
  placeholder,
  label,
  error,
  helperText,
  disabled = false,
  multiline = false,
  numberOfLines = 1,
  secureTextEntry = false,
  keyboardType = 'default',
  autoCapitalize = 'none',
  icon,
  iconRight,
  style,
  inputStyle,
}: InputProps) {
  const [isFocused, setIsFocused] = useState(false);

  const hasError = !!error;
  const showHelper = helperText || error;

  const getBorderColor = () => {
    if (hasError) return colors.error;
    if (isFocused) return colors.orange500;
    return colors.border;
  };

  return (
    <View style={[{ gap: spacing.xs }, style]}>
      {label && <Label color={hasError ? colors.error : colors.textMuted}>{label}</Label>}
      
      <View
        style={{
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.md,
          paddingVertical: multiline ? spacing.md : spacing.sm,
          backgroundColor: disabled ? colors.slate100 : colors.panel,
          borderWidth: 1.5,
          borderColor: getBorderColor(),
          borderRadius: radius.md,
          minHeight: multiline ? 80 : 44,
          boxShadow: isFocused && !hasError ? shadows.sm : undefined,
        }}
      >
        {icon && (
          <View style={{ width: 20, height: 20, marginTop: multiline ? 2 : 0 }}>
            {icon}
          </View>
        )}
        
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          editable={!disabled}
          multiline={multiline}
          numberOfLines={multiline ? numberOfLines : 1}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          style={[
            {
              flex: 1,
              fontFamily: typography.fontSans,
              fontSize: typography.fontSize.base,
              fontWeight: typography.fontWeight.normal,
              color: colors.text,
              padding: 0,
              textAlignVertical: multiline ? 'top' : 'center',
            },
            inputStyle,
          ]}
        />
        
        {iconRight && (
          <View style={{ width: 20, height: 20, marginTop: multiline ? 2 : 0 }}>
            {iconRight}
          </View>
        )}
      </View>

      {showHelper && (
        <Small color={hasError ? colors.error : colors.textMuted}>
          {error || helperText}
        </Small>
      )}
    </View>
  );
}

// Search input variant
export function SearchInput({
  value,
  onChangeText,
  placeholder = 'Search...',
  style,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  style?: ViewStyle;
}) {
  return (
    <Input
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      style={style}
      icon={
        <View style={{ width: 16, height: 16, backgroundColor: colors.slate400, borderRadius: 8 }} />
      }
    />
  );
}
