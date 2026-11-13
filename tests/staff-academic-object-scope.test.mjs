import test from 'node:test';
import assert from 'node:assert/strict';
import {academicObjectFromRequest} from '../server/api/_lib/staffAcademicObjectScope.js';
test('M049 scope mapping',()=>{
 const id='20000000-0000-4000-8000-000000000071';
 const got=academicObjectFromRequest({url:'/api/admin/student-report-preview',method:'GET',query:{studentId:id}});
 assert.deepEqual(got,{type:'student',id,action:'read'});
});
