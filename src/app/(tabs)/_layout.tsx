import { Redirect } from 'expo-router';
import { TopTabs } from 'expo-router/js-top-tabs';
import { TabBar } from '../../components/TabBar';
import { useSession } from '../../lib/session';
import { colors } from '../../lib/theme';

/** Main app destinations. Reels is a separate screen; the dock exposes five core actions. */
export default function TabsLayout() {
  const { user, profile } = useSession();
  if (user === null) return <Redirect href="/welcome" />;
  if (user && profile === null) return <Redirect href="/profile-setup" />;

  return (
    <TopTabs
      tabBarPosition="bottom"
      tabBar={(props) => <TabBar state={props.state} onTab={(key) => props.navigateToTab(key)} />}
      // Navigation is controlled by the visible dock; prevent horizontal swipes
      // from opening destinations that users did not select from the navigation bar.
      screenOptions={{ swipeEnabled: false, lazy: true, sceneStyle: { backgroundColor: colors.surface100 } }}
    >
      <TopTabs.Screen name="home" />
      <TopTabs.Screen name="reels" />
      <TopTabs.Screen name="chats" />
      <TopTabs.Screen name="market" />
      <TopTabs.Screen name="me" />
    </TopTabs>
  );
}
