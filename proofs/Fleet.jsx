import React from 'react';
import {Text} from 'react-native';
export default function Fleet({shipment, quantity, release}) {
  return <Text>{shipment} · {quantity} · {release}</Text>;
}
