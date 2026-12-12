import { StatusBar, View } from 'react-native';
import { AppShell } from '@sc/ui';

const apiBase = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:4401';

export default function App() {
  return (
    <View style={{ flex: 1, paddingTop: StatusBar.currentHeight ?? 0, paddingBottom: 18, backgroundColor: '#F8FAFC' }}>
      <StatusBar barStyle="dark-content" />
      <AppShell apiBase={apiBase} />
    </View>
  );
}
