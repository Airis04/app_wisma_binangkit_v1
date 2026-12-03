import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyProbe } from '../scripts/midtrans-probe-result.mjs';

test('Core HTTP 200 dengan status_code 404 dan HTTP 404 diterima sebagai order belum ada', () => {
  for (const http of [200,404]) assert.equal(classifyProbe('core_status',http,{status_code:'404'}).expected,true);
});
test('Auth/permission tidak ditafsirkan sebagai probe sukses dari status HTTP atau body', () => {
  for (const [code,result] of [[401,'AUTH_REJECTED'],[403,'PERMISSION_REJECTED']]) {
    for (const http of [200,code]) assert.equal(classifyProbe('core_status',http,{status_code:String(code)}).result,result);
    assert.equal(classifyProbe('snap_validation_no_order',code,null).expected,false);
  }
});
test('HTTP 200 saja atau transaksi yang benar-benar ada tidak menjadi hasil validasi order kosong', () => {
  assert.equal(classifyProbe('core_status',200,null).expected,false);
  assert.equal(classifyProbe('core_status',200,{status_code:'200',transaction_id:'fixture'}).expected,false);
  assert.equal(classifyProbe('core_status',200,{status_code:'404',transaction_id:'fixture'}).expected,false);
});
test('Probe Snap menerima validasi 400, bukan respons 201 atau 5xx', () => {
  assert.equal(classifyProbe('snap_validation_no_order',400,{error_messages:['fixture']}).expected,true);
  for (const http of [201,500,503]) assert.equal(classifyProbe('snap_validation_no_order',http,{}).expected,false);
});
