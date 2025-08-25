import React from 'react';
import { Platform, StyleSheet, Text, TextProps, View } from 'react-native';

interface GoldTextProps extends TextProps { children: React.ReactNode; size?: number; }

// Static mid-gold embossed heading text.
export function GoldText({ children, style, size = 24, ...rest }: GoldTextProps) {
  return (
    <View style={styles.wrap}>
      <Text
        {...rest}
        style={[
          styles.base,
          {
            fontSize: size,
            color: '#d4af37',
            textShadowColor: '#8a6b1a',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 2,
          },
          style,
        ]}
      >
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position:'relative' },
  base: {
    fontWeight: '700',
    letterSpacing: 1,
    fontFamily: Platform.select({ ios: 'System', android: 'sans-serif-medium', default: 'System' }),
  },
});

export default GoldText;
