import { Redirect } from 'expo-router';
import { TopTabs } from 'expo-router/js-top-tabs';
import { TabBar } from '../../components/TabBar';
import { useSession } from '../../lib/session';
import { colors } from '../../lib/theme';

/** The four main screens side by side: swipe left or right to move between them, or tap the bar. */
export default function TabsLayout() {
  const { user, profile } = useSession();
  if (user === null) return <Redirect href="/welcome" />;
  if (user && profile === null) return <Redirect href="/profile-setup" />;

  return (
    <TopTabs
      tabBarPosition="bottom"
      tabBar={(props) => <TabBar state={props.state} onTab={(key) => props.navigateToTab(key)} />}
      screenOptions={{ swipeEnabled: true, lazy: true, sceneStyle: { backgroundColor: colors.surface100 } }}
    >
      <TopTabs.Screen name="home" />
      <TopTabs.Screen name="reels" />
      <TopTabs.Screen name="market" />
      <TopTabs.Screen name="chats" />
      <TopTabs.Screen name="me" />
    </TopTabs>
  );
}
