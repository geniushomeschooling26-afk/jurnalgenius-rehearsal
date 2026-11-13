import {executePreviewStaffMasterBootstrap}
  from '../_lib/staffMasterPreviewBootstrap.js';

export default async function handler(req,res){
  return executePreviewStaffMasterBootstrap(req,res);
}
