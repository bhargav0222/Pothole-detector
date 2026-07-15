import React from 'react';
import { StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { dark } from './src/constants/theme';
import { PotholeDetectorScreen } from './src/screens/PotholeDetectorScreen';

const Stack = createNativeStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
      <StatusBar barStyle="light-content" backgroundColor={dark.background} />
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: dark.background },
        }}
      >
        <Stack.Screen name="PotholeDetector" component={PotholeDetectorScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
