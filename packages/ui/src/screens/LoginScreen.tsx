import { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Brand, Button, Field, Row, T } from '../components';
import { colors } from '../theme';

interface Props {
  onLogin: (email: string, password: string) => void;
  busy: boolean;
  error?: string;
}

export function LoginScreen({ onLogin, busy, error }: Props) {
  const wide = useWindowDimensions().width > 820 && Platform.OS === 'web';
  const [credentials, setCredentials] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('dispatch');
  const submit = () => (credentials ? onLogin(email.trim(), password) : onLogin(role + '@sc.local', role));
  return (
    <View testID="signin" style={{ flex: 1, flexDirection: 'row', backgroundColor: '#fff', padding: wide ? 16 : 0 }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 30 }}
        style={{ flex: 1 }}
      >
        <View style={{ width: '100%', maxWidth: 350, gap: 30 }}>
          <Brand />
          <View style={{ gap: 8 }}>
            <T variant="title" style={{ fontSize: 32, lineHeight: 40, letterSpacing: -1.2 }}>
              Control room
            </T>
            <T style={{ color: colors.muted }}>
              {credentials ? 'Sign in to your workspace.' : 'Choose a role for the simulation.'}
            </T>
          </View>
          {credentials ? (
            <View style={{ gap: 12 }}>
              <Field value={email} onChangeText={setEmail} placeholder="Email" />
              <Field
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                secureTextEntry
                onSubmitEditing={submit}
              />
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {Object.entries({ dispatch: 'Dispatcher', super: 'Supervisor', quality: 'Quality', buyer: 'Buyer' }).map(
                ([id, label]) => (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: role === id }}
                    onPress={() => setRole(id)}
                    key={id}
                  >
                    <Row
                      style={{
                        justifyContent: 'space-between',
                        padding: 14,
                        borderWidth: 1,
                        borderColor: role === id ? '#EA580C' : colors.borderSoft,
                        borderRadius: 10,
                        backgroundColor: role === id ? '#FFF7ED' : 'white',
                      }}
                    >
                      <T style={{ fontWeight: '500' }}>{label}</T>
                      <View
                        style={{
                          height: 16,
                          width: 16,
                          borderRadius: 8,
                          borderWidth: role === id ? 5 : 1,
                          borderColor: role === id ? '#EA580C' : colors.border,
                        }}
                      />
                    </Row>
                  </Pressable>
                ),
              )}
            </View>
          )}
          <View style={{ gap: 14 }}>
            {error ? <T style={{ color: colors.red }}>{error}</T> : null}
            <Button
              label={busy ? 'Signing in…' : credentials ? 'Sign in' : 'Open demo'}
              onPress={submit}
              disabled={busy}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setCredentials(!credentials)}
              style={{ alignSelf: 'center', padding: 8 }}
            >
              <T variant="small">{credentials ? 'Use a demo role' : 'Sign in with email'}</T>
            </Pressable>
          </View>
        </View>
      </ScrollView>
      {wide ? (
        <Image
          resizeMode="cover"
          source={{ uri: '/transit.webp' }}
          style={{ width: '53%', borderRadius: 18, backgroundColor: '#eeeae4' }}
        />
      ) : null}
    </View>
  );
}
