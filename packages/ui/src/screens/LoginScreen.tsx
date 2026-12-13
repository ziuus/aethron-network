/**
 * Premium Login Screen — Aethron Network
 *
 * Orange-themed authentication with role selection
 */

import { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { H1, Body, Small, Caption } from '../design-system/typography';
import { Button } from '../design-system/Button';
import { Input } from '../design-system/Input';
import { Card } from '../design-system/Card';
import { colors, spacing, radius } from '../design-system/tokens';

type DemoRoleKey = 'supervisor' | 'dispatcher' | 'buyer' | 'driver';

export interface LoginScreenProps {
  onLogin: (email: string, password: string) => void;
  onDemoLogin?: (role: DemoRoleKey) => void;
  onSwitchEnv?: () => void;
  modeLabel: string;
  demo?: boolean;
  busy: boolean;
  error?: string;
}

export function LoginScreen({ onLogin, onDemoLogin, onSwitchEnv, busy, error, modeLabel, demo = false }: LoginScreenProps) {
  const wide = useWindowDimensions().width > 820 && Platform.OS === 'web';
  const [credentials, setCredentials] = useState(!demo);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<DemoRoleKey>('supervisor');

  const submit = () => {
    if (!demo || credentials) return onLogin(email.trim(), password);
    if (onDemoLogin) return onDemoLogin(role);
    const emailPrefix = role === 'supervisor' ? 'super' : role === 'dispatcher' ? 'dispatch' : role;
    return onLogin(emailPrefix + '@sc.local', emailPrefix);
  };

  const roles: { id: DemoRoleKey; label: string; desc: string }[] = [
    { id: 'supervisor', label: 'Supervisor', desc: 'Command Center: network risk, approvals & assurance' },
    { id: 'dispatcher', label: 'Dispatcher', desc: 'Fleet Control: map tracking, dispatches & recovery' },
    { id: 'buyer', label: 'Warehouse Manager', desc: 'Inventory Ops: stock risk, replenishment & dock receipts' },
    { id: 'driver', label: 'Driver', desc: 'My Delivery: interactive route map, stops & issue reports' },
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
          <View style={{ flexDirection:'row', alignItems:'center',gap:12 }}>
            {Platform.OS==='web'?<Image source={{uri:'/aethron.svg'}} style={{width:44,height:44}}/>:<Body style={{fontSize:32,color:colors.orange600}}>A</Body>}
            <Caption style={{ color: colors.orange600, fontWeight: '700', fontSize: 15, letterSpacing: -0.3 }}>
              Intelligence in motion.
            </Caption>
          </View>

          {/* Header */}
          <View style={{ gap: spacing.sm }}>
            <H1 style={{ fontSize: 36, letterSpacing: -1.5 }}>Aethron Network</H1>
            <Small style={{color:colors.textMuted,lineHeight:21}}>
              {credentials 
                ? 'Sign in with your team account. Your role opens the right workspace.' 
                : demo 
                  ? 'Choose your role to explore Aethron Network in simulation mode.'
                  : 'Available roles: Supervisor, Dispatcher, Warehouse Manager, Driver'}
            </Small>
            {credentials&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{roles.map(item=><View key={item.id} style={{borderRadius:10,paddingHorizontal:10,paddingVertical:6,backgroundColor:colors.panel}}><Small style={{fontSize:12,color:colors.textMuted}}>{item.label}</Small></View>)}</View>}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <Body style={{ color: colors.textMuted, lineHeight: 24 }}>
                {modeLabel} · {credentials ? 'Sign in' : demo ? 'One-click sandbox' : 'Sign in'}
              </Body>
              {onSwitchEnv && (
                <Pressable
                  accessibilityRole="button"
                  onPress={onSwitchEnv}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 16,
                    backgroundColor: demo ? colors.panel : colors.orange50,
                    borderWidth: 1,
                    borderColor: colors.orange500,
                  }}
                >
                  <Small style={{ color: colors.orange600, fontWeight: '700' }}>
                    {demo ? 'Live Operations →' : 'Try Simulation →'}
                  </Small>
                </Pressable>
              )}
            </View>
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
              {!demo && (
                <Card variant="flat" padding="md" style={{ backgroundColor: colors.orange50, borderLeftWidth: 3, borderLeftColor: colors.orange500 }}>
                  <Small style={{ color: colors.orange900, lineHeight: 19 }}>
                    Live Operations requires team credentials. Use "Sign in with credentials" below to access your assigned workspace.
                  </Small>
                </Card>
              )}
              {roles.map(({ id, label, desc }) => (
                <Pressable
                  accessibilityRole={onDemoLogin?"button":"radio"}
                  accessibilityState={onDemoLogin?{disabled:busy}:{checked:role===id}}
                  disabled={busy||!onDemoLogin}
                  onPress={() => {setRole(id);onDemoLogin?.(id)}}
                  key={id}
                  style={{ opacity: !demo && !onDemoLogin ? 0.6 : 1 }}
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
                      {onDemoLogin && <View
                        style={{
                          height: 20,
                          width: 20,
                          borderRadius: 10,
                          borderWidth: role === id ? 6 : 2,
                          borderColor: role === id ? colors.orange600 : colors.slate300,
                          backgroundColor: colors.panel,
                        }}
                      />}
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

            {(credentials || !onDemoLogin) && <Button onPress={submit} disabled={busy} loading={busy} fullWidth size="lg">
              {busy ? 'Authenticating...' : credentials ? 'Sign In' : 'Open demo'}
            </Button>}

            {demo && !onDemoLogin && (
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
