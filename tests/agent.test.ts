import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scheduleAt,preserveSchedule} from '../server/agent.js';
test('schedule metadata stays private and survives draft edits',()=>{
 const p={status:'draft',content:JSON.stringify({intro:'old',_movieScheduledAt:'2030-01-01T23:00:00Z'})};
 assert.equal(scheduleAt(p),'2030-01-01T23:00:00Z');
 assert.deepEqual(JSON.parse(preserveSchedule(p,JSON.stringify({intro:'edited',_movieScheduledAt:'2040-01-01T00:00:00Z'}),'draft')),{intro:'edited',_movieScheduledAt:'2030-01-01T23:00:00Z'});
 assert.deepEqual(JSON.parse(preserveSchedule(p,JSON.stringify({intro:'edited'}),'published')),{intro:'edited'});
 assert.equal(scheduleAt({...p,status:'published'}),'');
});
test('invalid schedule markers are rejected',()=>{
 assert.equal(scheduleAt({status:'draft',content:'{"_movieScheduledAt":"invalid"}'}),'');
 assert.equal(scheduleAt({status:'draft',content:'not json'}),'');
 assert.deepEqual(JSON.parse(preserveSchedule({status:'draft',content:'{}'},'{"_movieScheduledAt":"2030-01-01T00:00:00Z"}','draft')),{});
});
