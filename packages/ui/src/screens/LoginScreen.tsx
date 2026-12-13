/**
 * Premium Login Screen — SupplyChain Sentinel
 *
 * Orange-themed authentication with role selection
 */

import { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { H1, Body, Small, Caption } from '../design-system/typography';
import { Button } from '../design-system/Button';
import { Input } from '../design-system/Input';
import { Card } from '../design-system/Card';
import { colors, spacing, radius, shadows } from '../design-system/tokens';

interface Props {
  onLogin: (email: string, password: string) => void;
  modeLabel:string;demo?: boolean;
  busy: boolean;
  error?: string;
}

export function LoginScreen({ onLogin, busy, error, modeLabel,demo = false }: Props) {
  const wide = useWindowDimensions().width > 820 && Platform.OS === 'web';
  const [credentials, setCredentials] = useState(!demo);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('super');

  const submit = () => (!demo || credentials ? onLogin(email.trim(), password) : onLogin(role + '@sc.local', role));

  const roles = [
    { id: 'super', label: 'Supervisor', desc: 'Review risk and approve recovery' },
    { id: 'dispatch', label: 'Dispatcher', desc: 'Track vehicles and dispatch plans' },
    { id: 'buyer', label: 'Warehouse Manager', desc: 'Manage stock and replenishment' },
    { id: 'driver', label: 'Driver', desc: 'View my delivery and report issues' },
  ];

  return (
    <View
      testID="signin"
      style={{
        flex: 1,
        flexDirection: 'row',
        backgroundColor: colors.bg,
        padding: wide ? spacing.lg : 0,
      }}
    >
      {/* Login Form */}
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: wide ? spacing['4xl'] : spacing.xl,
        }}
        style={{ flex: 1 }}
      >
        <View style={{ width: '100%', maxWidth: 420, gap: spacing.xl }}>
          {/* Logo and Brand */}
          <View style={{ gap: spacing.sm }}>
            <View
              style={{
                width: 44,
                height: 44,
                backgroundColor: colors.orange500,
                borderRadius: radius.lg,
                boxShadow: shadows.orange,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Body
                style={{
                  fontSize: 24,
                  lineHeight: 32,
                  letterSpacing: -2,
                  color: colors.textInverse,
                  fontWeight: '900',
                }}
              >
                ///
              </Body>
            </View>
            <Caption style={{ color: colors.orange600, fontWeight: '700', fontSize: 15, letterSpacing: -0.3 }}>
              Sentinel
            </Caption>
          </View>

          {/* Header */}
          <View style={{ gap: spacing.sm }}>
            <H1 style={{ fontSize: 36, letterSpacing: -1.5 }}>Control room</H1>
            <Body style={{ color: colors.textMuted, lineHeight: 24 }}>
              {modeLabel} · {credentials ? 'Sign in' : 'Choose a demo role'}
            </Body>
          </View>

          {/* Form Content */}
          {credentials ? (
            <View style={{ gap: spacing.lg }}>
              <Input
                value={email}
                onChangeText={setEmail}
                placeholder="email@organization.com"
                label="Email Address"
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <Input
                value={password}
                onChangeText={setPassword}
                placeholder="Enter your password"
                label="Password"
                secureTextEntry
              />
            </View>
          ) : (
            <View style={{ gap: spacing.md }}>
              {roles.map(({ id, label, desc }) => (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: role === id }}
                  onPress={() => setRole(id)}
                  key={id}
                >
                  <Card
                    variant={role === id ? 'elevated' : 'default'}
                    padding="md"
                    style={{
                      borderWidth: 1,
                      borderColor: role === id ? colors.orange500 : colors.border,
                      backgroundColor: role === id ? colors.orange50 : colors.panel,
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Body style={{ fontWeight: '600', fontSize: 16 }}>{label}</Body>
                        {<Small style={{ color: colors.textMuted, lineHeight: 19 }}>{desc}</Small>}
                      </View>
                      <View
                        style={{
                          height: 20,
                          width: 20,
                          borderRadius: 10,
                          borderWidth: role === id ? 6 : 2,
                          borderColor: role === id ? colors.orange600 : colors.slate300,
                          backgroundColor: colors.panel,
                        }}
                      />
                    </View>
                  </Card>
                </Pressable>
              ))}
            </View>
          )}

          {/* Actions */}
          <View style={{ gap: spacing.lg }}>
            {error && (
              <Card
                variant="flat"
                padding="md"
                style={{ backgroundColor: colors.errorBg, borderLeftWidth: 3, borderLeftColor: colors.error }}
              >
                <Small style={{ color: colors.error }}>{error}</Small>
              </Card>
            )}

            <Button onPress={submit} disabled={busy} loading={busy} fullWidth size="lg">
              {busy ? 'Authenticating...' : credentials ? 'Sign In' : 'Open demo'}
            </Button>

            {demo && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setCredentials(!credentials)}
                style={{ alignSelf: 'center', padding: spacing.sm }}
              >
                <Small style={{ color: colors.orange600, fontWeight: '500' }}>
                  {credentials ? '← Back to demo roles' : 'Sign in with credentials →'}
                </Small>
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Hero Image - Desktop Only */}
      {wide && (
        <View style={{ width: '50%', padding: spacing.lg }}>
          <Card
            variant="elevated"
            padding="xs"
            style={{
              height: '100%',
              overflow: 'hidden',
              backgroundColor: colors.slate900,
            }}
          >
            <Image
              resizeMode="cover"
              source={{ uri: '/transit.webp' }}
              style={{
                width: '100%',
                height: '100%',
                borderRadius: radius.md,
                opacity: 0.9,
              }}
            />
          </Card>
        </View>
      )}
    </View>
  );
}
