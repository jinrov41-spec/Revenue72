import assert from "node:assert/strict";
import test from "node:test";
import { MAX_INPUT_BYTES, TRIAL_MAX_ROWS, SAMPLE_DATASETS, parseDelimitedText, suggestColumnMapping,
         auditOrders, buildVendorStatements, computeOrderSnapshotSignature, toCsvWithBom } from "../sandbox-core.mjs";
const from=(source)=>{const parsed=parseDelimitedText(source);return [parsed.rows,suggestColumnMapping(parsed.headers)];};
const check=(rows,map,overrides={})=>auditOrders(rows,map,{defaultVatMode:"별도",overrides});
const [rows,map]=from(SAMPLE_DATASETS.clean.csv);

test("sample B order values stay exact when onions ship 5 of 8: one row 90,000 + 9,000 = 99,000",()=>{
 const before=check(rows,map);
 const after=check(rows,map,{1:{shipQty:"5"}});
 const r=after.rows.find(x=>x.item==="양파 10kg");
 assert.deepEqual([r.orderQty,r.shipQty,r.supply,r.vat,r.total],[8,5,90000,9000,99000]);
 assert.equal(after.summary.totalAmount,708400);
 assert.equal(buildVendorStatements(after.rows).find(s=>s.vendor==="한빛식자재").items.find(x=>x.item==="양파 10kg").shipQty,5);
 assert.notEqual(computeOrderSnapshotSignature(before.rows,"별도",map),computeOrderSnapshotSignature(after.rows,"별도",map));
 assert.equal(before.rows[1].shipQty,8);
});
test("over-shipment is still blocked and does not become a statement item",()=>{
 const a=check(rows,map,{1:{shipQty:"9"}});
 const r=a.rows.find(x=>x.item==="양파 10kg");
 assert.equal(r.overrideError,true);
 assert.ok(buildVendorStatements(a.rows).every(s=>s.items.every(x=>x.item!=="양파 10kg")));
});
test("sample A keeps the same two issue rows and a comma-grouped price stays parseable",()=>{
 const a=check(...from(SAMPLE_DATASETS.messy.csv));
 assert.equal(a.summary.errorCount,2);
 assert.equal(a.rows[0].unitPrice,42000);
});
test("CSV/TSV container limits and first-20 scope are unchanged",()=>{
 assert.equal(TRIAL_MAX_ROWS,20);
 assert.equal(MAX_INPUT_BYTES,5*1024*1024);
 assert.throws(()=>parseDelimitedText("a".repeat(MAX_INPUT_BYTES+1)),/5MiB/);
 const full=["거래처명\t상품명\t수량\t단가\tVAT",...Array.from({length:21},(_,i)=>"가상거래처\t품목"+i+"\t1\t1000\t별도")].join("\n");
 const result=check(...from(full));
 assert.equal(result.summary.totalRows,20);
 assert.equal(result.summary.truncatedCount,1);
});
test("the CSV helper keeps BOM, wrapping, quoting and its existing formula guard",()=>{
 const csv=toCsvWithBom(["품목","값"],[["가상,\"예시\"","=1+1"]]);
 assert.ok(csv.startsWith('\uFEFF"품목","값"\r\n'));
 assert.ok(csv.includes('"가상,""예시"""'));
 assert.ok(csv.includes("\"'=1+1\""));
});
