import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleProp, ViewStyle, TextStyle } from 'react-native';
import { orderRepChips, repLabel, REP_TOP } from '../lib/representation';

// The Representation section shared by the catalog filter screens and the
// Newbies sheet. Each screen passes its own chip styles so it matches the
// chips around it. Renders nothing when no book has a group.
export default function RepresentationChips({
  counts, selected, onToggle, label = 'Representation',
  labelStyle, rowStyle, chipStyle, chipActiveStyle, textStyle, textActiveStyle,
  moreStyle, moreTextStyle, showCounts = false,
}: {
  counts: Record<string, number>;
  selected: string[];
  onToggle: (key: string) => void;
  label?: string;
  labelStyle?: StyleProp<TextStyle>;
  rowStyle?: StyleProp<ViewStyle>;
  chipStyle?: StyleProp<ViewStyle>;
  chipActiveStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  textActiveStyle?: StyleProp<TextStyle>;
  moreStyle?: StyleProp<ViewStyle>;
  moreTextStyle?: StyleProp<TextStyle>;
  showCounts?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const keys = orderRepChips(counts, selected);
  if (!keys.length) return null;

  // Selected chips past the top stay visible when collapsed.
  const shown = showAll ? keys : keys.filter((k, i) => i < REP_TOP || selected.includes(k));

  return (
    <>
      <Text style={labelStyle}>{label}</Text>
      <View style={rowStyle}>
        {shown.map((k) => {
          const active = selected.includes(k);
          return (
            <TouchableOpacity
              key={k}
              style={[chipStyle, active && chipActiveStyle]}
              onPress={() => onToggle(k)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[textStyle, active && textActiveStyle]}>
                {repLabel(k)}{showCounts ? ` (${counts[k] ?? 0})` : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {keys.length > REP_TOP && (
        <TouchableOpacity onPress={() => setShowAll((v) => !v)} style={moreStyle} accessibilityRole="button">
          <Text style={moreTextStyle}>{showAll ? 'Show fewer' : `Show more (${keys.length - REP_TOP})`}</Text>
        </TouchableOpacity>
      )}
    </>
  );
}
