/* Admin: generic create / update / delete for curriculum and learning records. */
/* ---------- admin: CRUD ---------- */
function adminLabel(resource,item){
  if(resource==="grades"||resource==="subjects")return item.name||"Unnamed record";
  if(resource==="books")return `${item.title||"Untitled book"} (${item.published?"Published":"Unpublished"})`;
  if(resource==="chapters")return `Chapter ${item.chapter_no}: ${item.title||"Untitled chapter"}`;
  if(resource==="pages")return `Page ${item.page_no}`;
  if(resource==="topics")return item.tag||"Untitled topic";
  return item.title||item.name||item.tag||"Record";
}
async function loadAdminRecordsCache(resource){
  if(!adminRecordCache[resource])adminRecordCache[resource]=await getAllCurriculumItems(`/curriculum/admin/${resource}`);
  return adminRecordCache[resource];
}
async function loadAdminRecords(group){
  const resource=group==="learning"?$("adminLearningResource").value:$("adminResource").value;
  const select=group==="learning"?$("adminLearningRecordSelect"):$("adminRecordSelect");
  select.innerHTML='<option value="">Loading records…</option>';
  try{
    const items=await getAllCurriculumItems(`/curriculum/admin/${resource}`);
    adminRecordCache[resource]=items;
    select.innerHTML='<option value="">Select a record</option>'+items.map(item=>`<option value="${safe(item.id)}">${safe(adminLabel(resource,item))}</option>`).join("");
    (group==="learning"?$("adminLearningHint"):$("adminRecordHint")).textContent=`${items.length} ${resource} record(s) loaded. Select by name; record IDs are supplied automatically.`;
  }catch(error){
    select.innerHTML='<option value="">Could not load records</option>';
    throw error;
  }
}
async function loadAdminParentFields(group,selectedRecord=null){
  const prefix=group==="learning"?"adminLearning":"admin";
  const container=$(group==="learning"?"adminLearningParentFields":"adminParentFields");
  if(!currentUser||currentUser.role!=="admin")return;
  const resource=$(prefix+"Resource").value;
  const operation=$(prefix+"Operation").value;
  container.innerHTML="";
  if(operation!=="create"&&operation!=="update")return;
  const relationMap={
    subjects:[{field:"grade_id",label:"Parent grade",resource:"grades"}],
    books:[{field:"subject_id",label:"Parent subject",resource:"subjects"}],
    chapters:[{field:"book_id",label:"Parent book",resource:"books"}],
    pages:[{field:"book_id",label:"Parent book",resource:"books"},{field:"chapter_id",label:"Parent chapter",resource:"chapters"}],
    topics:[{field:"chapter_id",label:"Parent chapter",resource:"chapters"}]
  };
  const relations=relationMap[resource]||[];
  if(!relations.length)return;
  const optionsByResource={};
  for(const relation of relations){
    if(!optionsByResource[relation.resource])optionsByResource[relation.resource]=await getAllCurriculumItems(`/curriculum/admin/${relation.resource}`);
  }
  if((resource==="pages"||resource==="topics")&&!optionsByResource.books)optionsByResource.books=await getAllCurriculumItems("/curriculum/admin/books");
  for(const relation of relations){
    const records=optionsByResource[relation.resource]||[];
    const selectId=`${prefix}Parent_${relation.field}`;
    let labelFor=item=>adminLabel(relation.resource,item);
    if(relation.resource==="chapters"){
      const bookNames=new Map((optionsByResource.books||[]).map(book=>[book.id,book.title]));
      labelFor=item=>`Chapter ${item.chapter_no}: ${item.title} — ${bookNames.get(item.book_id)||"Book"}`;
    }else if(relation.resource==="books"){
      labelFor=item=>`${item.title||"Untitled book"} — ${item.grade_name||"Grade"} / ${item.subject_name||"Subject"}`;
    }else if(relation.resource==="subjects"){
      const grades=await getAllCurriculumItems("/curriculum/admin/grades");
      const gradeNames=new Map(grades.map(grade=>[grade.id,grade.name]));
      labelFor=item=>`${item.name} — ${gradeNames.get(item.grade_id)||"Grade"}`;
    }
    const wrapper=document.createElement("div");wrapper.className="field";
    const label=document.createElement("label");label.htmlFor=selectId;label.textContent=relation.label;
    const select=document.createElement("select");
    select.id=selectId;select.dataset.parentField=relation.field;select.required=true;
    select.innerHTML='<option value="">Select by name</option>'+records.map(item=>`<option value="${safe(item.id)}">${safe(labelFor(item))}</option>`).join("");
    if(operation==="update"&&selectedRecord?.[relation.field])select.value=selectedRecord[relation.field];
    wrapper.append(label,select);container.append(wrapper);
  }
}
function setupAdminCrud(group){
  const prefix=group==="learning"?"adminLearning":"admin";
  const resourceSelect=$(prefix+"Resource"),operationSelect=$(prefix+"Operation"),recordSelect=$(prefix+"RecordSelect");
  const body=$(prefix+"Body"),result=$(prefix+"Result");
  const runButton=$(group==="learning"?"runAdminLearningCrud":"runAdminCrud");
  const refreshButton=$(group==="learning"?"refreshAdminLearningRecords":"refreshAdminRecords");
  const refresh=()=>loadAdminRecords(group).catch(error=>setStatus(error.message,true));
  resourceSelect.onchange=()=>{refresh();loadAdminParentFields(group).catch(error=>setStatus(error.message,true))};
  operationSelect.onchange=()=>{
    const create=operationSelect.value==="create";
    recordSelect.disabled=create;
    body.disabled=operationSelect.value==="delete";
    if(create)recordSelect.value="";
    if(operationSelect.value==="update"&&recordSelect.value)recordSelect.onchange();
    else loadAdminParentFields(group).catch(error=>setStatus(error.message,true));
  };
  recordSelect.onchange=()=>{
    if(operationSelect.value!=="update"||!recordSelect.value){
      loadAdminParentFields(group).catch(error=>setStatus(error.message,true));
      return;
    }
    loadAdminRecordsCache(resourceSelect.value).then(async items=>{
      const record=items.find(item=>String(item.id)===recordSelect.value);
      if(!record)return;
      const editable={...record};
      ["id","created_at","updated_at","grade_id","subject_id","book_id","chapter_id","grade_name","subject_name","pdf_available"].forEach(k=>delete editable[k]);
      body.value=JSON.stringify(editable,null,2);
      await loadAdminParentFields(group,record);
    }).catch(error=>setStatus(error.message,true));
  };
  operationSelect.onchange();
  refreshButton.onclick=refresh;
  runButton.onclick=async()=>{
    const resource=resourceSelect.value,operation=operationSelect.value,id=recordSelect.value;
    try{
      if(operation!=="create"&&!id)throw new Error("Select an existing record by name first.");
      let payload;
      if(operation!=="delete"){
        try{payload=JSON.parse(body.value||"{}")}catch{throw new Error("The details field must contain valid JSON.")}
        if(payload===null||typeof payload!=="object"||Array.isArray(payload))throw new Error("The details field must be a JSON object.");
      }
      if(operation==="create"||operation==="update"){
        const parentContainer=$(group==="learning"?"adminLearningParentFields":"adminParentFields");
        for(const parentSelect of parentContainer.querySelectorAll("[data-parent-field]")){
          if(!parentSelect.value)throw new Error(`Select ${parentSelect.dataset.parentField} by name.`);
          payload[parentSelect.dataset.parentField]=parentSelect.value;
        }
      }
      const url=`/curriculum/admin/${resource}`+(operation==="create"?"":`/${encodeURIComponent(id)}`);
      const response=await api(url,operation==="delete"?method("DELETE"):method(operation==="create"?"POST":"PATCH",payload));
      showJSON(result,response??{status:"deleted",resource});
      adminRecordCache={};
      setStatus(`${resource} ${operation} completed.`);
      await refresh();
      await loadManageBooks().catch(()=>{});
      await loadStorageBooks().catch(()=>{});
    }catch(error){
      showJSON(result,{error:error.message});
      setStatus(error.message,true);
    }
  };
}
setupAdminCrud("grades");
setupAdminCrud("learning");
