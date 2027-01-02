// FINLIP shared, local-only FIT activity reader. Raw scalar fields, no units or positions invented.
// Adapters decide which records and units each product needs. Header/data length checked;
// CRC and developer-field interpretation are not implemented. Unknown fields are skipped.
(function(root) {
  'use strict';
  const types = {
    0:[1,'getUint8',255], 1:[1,'getInt8',127], 2:[1,'getUint8',255],
    3:[2,'getInt16',32767], 4:[2,'getUint16',65535],
    5:[4,'getInt32',2147483647], 6:[4,'getUint32',4294967295],
    8:[4,'getFloat32',null], 9:[8,'getFloat64',null],
    10:[1,'getUint8',0],11:[2,'getUint16',0],12:[4,'getUint32',0],
    13:[1,'getUint8',255]
  };
  function decode(buf) {
    const view=ArrayBuffer.isView(buf)
      ? new DataView(buf.buffer,buf.byteOffset,buf.byteLength) : new DataView(buf);
    const u=i=>view.getUint8(i);
    if(view.byteLength<12 || String.fromCharCode(u(8),u(9),u(10),u(11))!=='.FIT')
      throw Error('Invalid FIT header');
    let i=u(0), end=i+view.getUint32(4,true), last=null;
    if(i<12 || i>view.byteLength || end>view.byteLength) throw Error('Truncated or invalid FIT header');
    const defs=[],records=[];let session={};
    const need=n=>{if(i+n>end)throw Error('Truncated FIT message')};
    while(i<end){
      const h=u(i++),compressed=!!(h&128),loc=compressed?(h>>5)&3:h&15;
      if(!compressed&&(h&64)){
        need(5);i++;const arch=u(i++);if(arch!==0&&arch!==1)throw Error('Invalid FIT architecture');
        const le=arch===0,g=view.getUint16(i,le);i+=2;let n=u(i++),f=[];
        need(n*3);
        for(let k=0;k<n;k++){f.push([u(i),u(i+1),u(i+2)&31]);i+=3}
        let dev=0;
        if(h&32){need(1);n=u(i++);need(n*3);for(let k=0;k<n;k++){dev+=u(i+1);i+=3}}
        defs[loc]={g,le,f,dev};continue;
      }
      const def=defs[loc];if(!def)throw Error('FIT definition missing');
      const rec={};
      // A compressed header replaces the timestamp, including when the compact definition omits 253.
      if(compressed){
        if(last===null)throw Error('FIT compressed timestamp without reference');
        let tt=last-last%32+(h&31);if(tt<last)tt+=32;
        if(tt>=4294967295)throw Error('Invalid FIT compressed timestamp');
        rec[253]=last=tt;
      }
      for(const [number,size,type] of def.f){
        if(compressed&&number===253)continue;
        need(size);const spec=types[type];
        if(spec&&size===spec[0]&&(def.g===20||def.g===18||number===253)){
          const v=view[spec[1]](i,def.le);
          if(Number.isFinite(v)&&v!==spec[2])rec[number]=v;
        }
        i+=size;
        if(number===253&&Number.isInteger(rec[253])&&rec[253]>=0&&rec[253]<4294967295)last=rec[253];
      }
      need(def.dev);i+=def.dev;
      if(def.g===20&&Number.isFinite(rec[253]))records.push(rec);
      if(def.g===18)session=rec;
    }
    return {records,session};
  }
  const api=Object.freeze({decode});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.FinlipFitRecords=api;
})(typeof globalThis==='object'?globalThis:this);
