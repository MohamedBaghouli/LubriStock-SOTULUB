import test from 'node:test';
import assert from 'node:assert/strict';
import { observations, type Serie } from '../src/services/historiqueIA';

const flux = (jour:number,quantite:number,net=0,expiration=Infinity) =>
  ({jour,quantite,net,expiration,sortie:net>0});
const donnees = (epuisement:number):Serie => ({
  flux:[flux(10,120000),flux(29,-20000,20000),flux(30+epuisement,-100000,100000)],
  achats:[{debut:21,fin:40,quantite:50000,livraison:37,recu:new Map([[27,10000],[36,40000]])}]
});

test('Les livraisons et annulations futures ne changent pas les entrées passées',()=>{
  const [ligne]=observations(donnees(7),750);
  assert.deepEqual(ligne,{periode:0,libre:100,net:20,frequence:1,attendu:40,arrivee:7,cible:2});
  assert.equal(observations(donnees(8),750)[0].cible,1);
  assert.equal(observations(donnees(30),750)[0].cible,1);
  assert.equal(observations(donnees(31),750)[0].cible,0);
});

test('Expiration, sorties du même jour, retours et réservation',()=>{
  const serie:Serie={achats:[],flux:[
    flux(1,90000,0,31),flux(3,-5000,5000,31),flux(3,-2000,2000,31),
    flux(5,3000,-3000,31),flux(15,-10000,0,31)
  ]};
  assert.deepEqual(observations(serie,750),[
    {periode:0,libre:76,net:4,frequence:1,attendu:0,arrivee:31,cible:2}
  ]);
  assert.deepEqual(observations({flux:[flux(10,10000)],achats:[]},750),[]);
});
