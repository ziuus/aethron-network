import { StatusBar, View } from 'react-native';
import { AppShell } from '@sc/ui';

const apiBase = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:4601';

export default function App() {
  return (
    <View style={{ flex: 1, paddingTop: Math.max(StatusBar.currentHeight ?? 0, 28), paddingBottom: 18, backgroundColor: '#FAFAF9' }}>
      <StatusBar barStyle="dark-content" />
      <AppShell apiBase={apiBase} />
    </View>
  );
}
