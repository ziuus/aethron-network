import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius, space, statusTone } from './theme';

type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'small' | 'label' | 'mono' | 'monoStrong';

const textStyles = StyleSheet.create({
  display: { color: colors.text, fontSize: 42, lineHeight: 46, fontWeight: '800', letterSpacing: -1.4 },
  title: { color: colors.text, fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.6 },
  heading: { color: colors.text, fontSize: 17, lineHeight: 22, fontWeight: '700', letterSpacing: -0.2 },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  label: {
    color: colors.faint,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  mono: { color: colors.text, fontSize: 13, lineHeight: 18, fontFamily: 'monospace' },
  monoStrong: { color: colors.text, fontSize: 18, lineHeight: 22, fontWeight: '700', fontFamily: 'monospace' },
});

export function T({
  variant = 'body',
  children,
  style,
  numberOfLines,
}: {
  variant?: TextVariant;
  children: ReactNode;
  style?: object;
  numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines} style={[textStyles[variant], style]}>
      {children}
    </Text>
  );
}

export function Panel({
  children,
  style,
  tone,
}: {
  children: ReactNode;
  style?: object;
  tone?: 'default' | 'raised' | 'quiet';
}) {
  const background = tone === 'raised' ? colors.raised : tone === 'quiet' ? colors.panelAlt : colors.panel;
  return <View style={[styles.panel, { backgroundColor: background }, style]}>{children}</View>;
}

export function Badge({ label, tone, subtle }: { label: string; tone?: keyof typeof colors; subtle?: boolean }) {
  const color = colors[tone ?? statusTone(label.toLowerCase())];
  return (
    <View
      style={[
        styles.badge,
        { borderColor: subtle ? colors.borderSoft : color, backgroundColor: subtle ? 'transparent' : `${color}18` },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.badgeText, { color: subtle ? colors.muted : color }]}>{label.replace(/_/g, ' ')}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  compact,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'quiet';
  disabled?: boolean;
  compact?: boolean;
}) {
  const palette = {
    primary: { bg: colors.text, fg: '#fff', border: colors.text },
    ghost: { bg: 'transparent', fg: colors.text, border: colors.border },
    danger: { bg: `${colors.red}18`, fg: colors.red, border: `${colors.red}66` },
    quiet: { bg: colors.raised, fg: colors.muted, border: colors.borderSoft },
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
      ]}
    >
      <Text style={[styles.buttonText, { color: palette.fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Metric({
  label,
  value,
  unit,
  tone,
  hint,
}: {
  label: string;
  value: string | number;
  unit?: string;
  tone?: keyof typeof colors;
  hint?: string;
}) {
  return (
    <Panel style={styles.metric}>
      <T variant="label">{label}</T>
      <View style={styles.metricValueRow}>
        <Text style={[styles.metricValue, { color: tone ? colors[tone] : colors.text }]}>{value}</Text>
        {unit ? <Text style={styles.metricUnit}>{unit}</Text> : null}
      </View>
      {hint ? <T variant="small">{hint}</T> : null}
    </Panel>
  );
}

export function Bar({
  value,
  tone = 'lime',
  height = 6,
}: {
  value: number;
  tone?: keyof typeof colors;
  height?: number;
}) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View style={[styles.barTrack, { height }]}>
      <View style={[styles.barFill, { width: `${pct * 100}%`, backgroundColor: colors[tone] }]} />
    </View>
  );
}

export function Field({
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  onSubmitEditing,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secureTextEntry?: boolean;
  onSubmitEditing?: () => void;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      placeholderTextColor={colors.faint}
      secureTextEntry={secureTextEntry}
      onSubmitEditing={onSubmitEditing}
      autoCapitalize="none"
      style={styles.input}
    />
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function Empty({ text }: { text: string }) {
  return (
    <View style={styles.empty}>
      <T variant="small">{text}</T>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.pill,
        {
          borderColor: active ? colors.lime : colors.border,
          backgroundColor: active ? `${colors.lime}14` : 'transparent',
        },
      ]}
    >
      <Text style={[styles.pillText, { color: active ? colors.lime : colors.muted }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: colors.borderSoft, borderRadius: radius.md, padding: space.md },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  dot: { width: 5, height: 5, borderRadius: 3 },
  badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  button: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: { paddingHorizontal: 10, paddingVertical: 6 },
  buttonText: { fontSize: 14, fontWeight: '700', letterSpacing: 0.3 },
  metric: { flex: 1, minWidth: 140, gap: 6 },
  metricValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  metricValue: { fontSize: 30, fontWeight: '800', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  metricUnit: { color: colors.faint, fontSize: 11, fontWeight: '600' },
  barTrack: { width: '100%', backgroundColor: colors.borderSoft, borderRadius: radius.pill, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radius.pill },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.panelAlt,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  divider: { height: 1, backgroundColor: colors.borderSoft, width: '100%' },
  empty: { paddingVertical: space.xl, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 11, paddingVertical: 5 },
  pillText: { fontSize: 11, fontWeight: '600' },
});

export function Brand() {
  return (
    <Row style={{ gap: 10 }}>
      <Row style={{ gap: 3, transform: [{ skewX: '-20deg' }], marginHorizontal: 3 }}>
        {[16, 24, 16].map((height, i) => (
          <View key={i} style={{ height, width: 6, borderRadius: 1.5, backgroundColor: '#EA580C' }} />
        ))}
      </Row>
      <T variant="heading" style={{ letterSpacing: -0.7, fontSize: 21, lineHeight: 28 }}>
        Sentinel
      </T>
    </Row>
  );
}
