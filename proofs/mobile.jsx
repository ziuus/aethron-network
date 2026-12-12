import React, {useEffect, useState} from 'react';
import {Text, View} from 'react-native';
import {registerRootComponent} from 'expo';
import Fleet from './Fleet';

function Proof() {
  const [snapshot, setSnapshot] = useState(null);
  useEffect(() => {
    fetch('http://127.0.0.1:28182/snapshot', {headers: {Authorization: 'Fixture operator-SH1'}})
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(setSnapshot).catch(() => setSnapshot(null));
  }, []);
  return <View>{snapshot ? <Fleet {...snapshot} release="v2"/> : <Text>Awaiting fixture</Text>}</View>;
}
registerRootComponent(Proof);
