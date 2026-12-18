/* Shared application state (session, curriculum position, reading timer). */
const $=id=>document.getElementById(id);
let accessToken=null,refreshToken=null,currentUser=null,parentChildren=[],selectedCurriculumStudentId=null,currPage=1,
    currState={level:"grades",grade:null,subject:null,book:null,chapter:null},
    readingProgress=null,readingBookmarks=[],readingTimerStartedAt=null,readingTimerInterval=null,readingTimerElapsed=0,
    readingTimerPage=null,readingTimerBookId=null,readingTimerBaseSeconds=0,readingTimerAutosaveInterval=null,readingTimerSavePromise=null,
    studentProfileExists=false,managedBooks=[],adminRecordCache={};
